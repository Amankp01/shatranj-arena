import crypto from 'node:crypto';
import {
  DEFAULT_RATING,
  DEFAULT_UNLOCKED_ITEMS,
  getTodayUtcDate,
  getYesterdayUtcDate,
  type BoardThemeId,
  type CompletedGameSummary,
  type GameResultReason,
  type Language,
  type LeaderboardEntry,
  type MoveRecord,
  type PieceColor,
  type PieceSetId,
  type UserProfile,
} from '@shatranj/shared';
import { pool } from './pool.js';
import type { TelegramInitUser } from '../auth/telegramAuth.js';

export interface SaveGameParams {
  id: string;
  roomCode: string;
  mode: 'online' | 'friend';
  status: 'waiting' | 'active' | 'finished' | 'aborted';
  timeControlId: '1+0' | '3+2' | '5+0' | '10+0';
  initialMs: number;
  incrementMs: number;
  rated: boolean;
  whiteUserId: string | null;
  blackUserId: string | null;
  fen: string;
  whiteMs: number;
  blackMs: number;
}

export interface FinishGameParams {
  id: string;
  status: 'finished' | 'aborted';
  fen: string;
  pgn: string;
  whiteMs: number;
  blackMs: number;
  winner: PieceColor | 'draw' | null;
  resultReason: GameResultReason | null;
  whiteDelta: number | null;
  blackDelta: number | null;
}

export interface IRepository {
  upsertTelegramUser(tgUser: TelegramInitUser): Promise<UserProfile>;
  getUserById(id: string): Promise<UserProfile | null>;
  updateUserPreferences(
    userId: string,
    patch: Partial<{
      language: Language;
      boardTheme: BoardThemeId;
      pieceSet: PieceSetId;
      soundEnabled: boolean;
    }>,
  ): Promise<UserProfile>;
  unlockItemWithPurchase(params: {
    userId: string;
    itemId: string;
    starAmount: number;
    chargeId: string;
    invoicePayload: string;
  }): Promise<UserProfile>;
  addFriendship(userIdA: string, userIdB: string): Promise<void>;
  getLeaderboard(scope: 'global' | 'friends', userId: string, limit?: number): Promise<LeaderboardEntry[]>;
  recordPuzzleSolve(userId: string, puzzleId: string, puzzleDate: string): Promise<{
    alreadySolved: boolean;
    puzzleStreak: number;
    bestPuzzleStreak: number;
  }>;
  hasSolvedPuzzle(userId: string, puzzleDate: string): Promise<boolean>;
  createGame(params: SaveGameParams): Promise<void>;
  recordGameMove(gameId: string, move: MoveRecord, fenAfter: string, whiteMs: number, blackMs: number): Promise<void>;
  markGameStarted(gameId: string, whiteUserId: string, blackUserId: string): Promise<void>;
  finishGameAndApplyElo(params: FinishGameParams, whiteUserId: string | null, blackUserId: string | null): Promise<void>;
  getRecentGamesForUser(userId: string, limit?: number): Promise<CompletedGameSummary[]>;
  getGameDetail(gameId: string): Promise<{ id: string; pgn: string; moves: MoveRecord[]; fen: string; winner: PieceColor | 'draw' | null; resultReason: string | null } | null>;
}

// ---------------------------------------------------------------------------
// PostgreSQL Implementation
// ---------------------------------------------------------------------------

function rowToUser(r: Record<string, unknown>): UserProfile {
  return {
    id: String(r.id),
    telegramId: Number(r.telegram_id),
    username: r.username ? String(r.username) : null,
    firstName: String(r.first_name),
    lastName: r.last_name ? String(r.last_name) : null,
    photoUrl: r.photo_url ? String(r.photo_url) : null,
    rating: Number(r.rating),
    peakRating: Number(r.peak_rating),
    wins: Number(r.wins),
    losses: Number(r.losses),
    draws: Number(r.draws),
    puzzleStreak: Number(r.puzzle_streak),
    bestPuzzleStreak: Number(r.best_puzzle_streak),
    lastPuzzleDate: r.last_puzzle_date ? new Date(String(r.last_puzzle_date)).toISOString().slice(0, 10) : null,
    language: (r.language === 'hi' ? 'hi' : 'en') as Language,
    boardTheme: String(r.board_theme) as BoardThemeId,
    pieceSet: String(r.piece_set) as PieceSetId,
    unlockedItems: Array.isArray(r.unlocked_items) ? (r.unlocked_items as string[]) : [...DEFAULT_UNLOCKED_ITEMS],
    soundEnabled: Boolean(r.sound_enabled),
    createdAt: new Date(String(r.created_at)).toISOString(),
  };
}

class PostgresRepository implements IRepository {
  async upsertTelegramUser(tgUser: TelegramInitUser): Promise<UserProfile> {
    const langHint: Language = tgUser.language_code?.startsWith('hi') ? 'hi' : 'en';
    const res = await pool!.query(
      `INSERT INTO users (telegram_id, username, first_name, last_name, photo_url, language)
       VALUES ($1, $2, $3, $4, $5, $6)
       ON CONFLICT (telegram_id) DO UPDATE SET
         username = EXCLUDED.username,
         first_name = EXCLUDED.first_name,
         last_name = EXCLUDED.last_name,
         photo_url = COALESCE(EXCLUDED.photo_url, users.photo_url)
       RETURNING *`,
      [
        tgUser.id,
        tgUser.username ?? null,
        tgUser.first_name.slice(0, 64),
        tgUser.last_name ? tgUser.last_name.slice(0, 64) : null,
        tgUser.photo_url ?? null,
        langHint,
      ],
    );
    return rowToUser(res.rows[0]);
  }

  async getUserById(id: string): Promise<UserProfile | null> {
    const res = await pool!.query('SELECT * FROM users WHERE id = $1', [id]);
    return res.rows[0] ? rowToUser(res.rows[0]) : null;
  }

  async updateUserPreferences(
    userId: string,
    patch: Partial<{ language: Language; boardTheme: BoardThemeId; pieceSet: PieceSetId; soundEnabled: boolean }>,
  ): Promise<UserProfile> {
    const current = await this.getUserById(userId);
    if (!current) throw new Error('User not found');

    const nextBoard = patch.boardTheme && current.unlockedItems.includes(`board:${patch.boardTheme}`)
      ? patch.boardTheme
      : current.boardTheme;
    const nextPiece = patch.pieceSet && current.unlockedItems.includes(`piece:${patch.pieceSet}`)
      ? patch.pieceSet
      : current.pieceSet;

    const res = await pool!.query(
      `UPDATE users SET language = $1, board_theme = $2, piece_set = $3, sound_enabled = $4
       WHERE id = $5 RETURNING *`,
      [
        patch.language ?? current.language,
        nextBoard,
        nextPiece,
        patch.soundEnabled ?? current.soundEnabled,
        userId,
      ],
    );
    return rowToUser(res.rows[0]);
  }

  async unlockItemWithPurchase(params: {
    userId: string;
    itemId: string;
    starAmount: number;
    chargeId: string;
    invoicePayload: string;
  }): Promise<UserProfile> {
    const client = await pool!.connect();
    try {
      await client.query('BEGIN');
      await client.query(
        `INSERT INTO star_purchases (user_id, item_id, star_amount, currency, telegram_payment_charge_id, invoice_payload)
         VALUES ($1, $2, $3, 'XTR', $4, $5)
         ON CONFLICT (telegram_payment_charge_id) DO NOTHING`,
        [params.userId, params.itemId, params.starAmount, params.chargeId, params.invoicePayload],
      );
      const userRes = await client.query(
        `UPDATE users
         SET unlocked_items = CASE
           WHEN unlocked_items ? $2 THEN unlocked_items
           ELSE unlocked_items || to_jsonb($2::text)
         END
         WHERE id = $1
         RETURNING *`,
        [params.userId, params.itemId],
      );
      await client.query('COMMIT');
      return rowToUser(userRes.rows[0]);
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }

  async addFriendship(userIdA: string, userIdB: string): Promise<void> {
    if (userIdA === userIdB) return;
    await pool!.query(
      `INSERT INTO friendships (user_id, friend_id) VALUES ($1, $2), ($2, $1) ON CONFLICT DO NOTHING`,
      [userIdA, userIdB],
    );
  }

  async getLeaderboard(scope: 'global' | 'friends', userId: string, limit = 50): Promise<LeaderboardEntry[]> {
    const query = scope === 'friends'
      ? `SELECT u.id, u.telegram_id, u.first_name, u.last_name, u.username, u.photo_url,
                u.rating, u.wins, u.losses, u.draws, u.puzzle_streak
         FROM users u
         WHERE u.id = $1 OR EXISTS (
           SELECT 1 FROM friendships f WHERE f.user_id = $1 AND f.friend_id = u.id
         )
         ORDER BY u.rating DESC, u.wins DESC
         LIMIT $2`
      : `SELECT id, telegram_id, first_name, last_name, username, photo_url,
                rating, wins, losses, draws, puzzle_streak
         FROM users
         ORDER BY rating DESC, wins DESC
         LIMIT $1`;

    const res = await pool!.query(query, scope === 'friends' ? [userId, limit] : [limit]);
    return res.rows.map((r, i) => ({
      rank: i + 1,
      id: String(r.id),
      telegramId: Number(r.telegram_id),
      displayName: [r.first_name, r.last_name].filter(Boolean).join(' '),
      username: r.username ? String(r.username) : null,
      photoUrl: r.photo_url ? String(r.photo_url) : null,
      rating: Number(r.rating),
      wins: Number(r.wins),
      losses: Number(r.losses),
      draws: Number(r.draws),
      puzzleStreak: Number(r.puzzle_streak),
    }));
  }

  async hasSolvedPuzzle(userId: string, puzzleDate: string): Promise<boolean> {
    const res = await pool!.query(
      `SELECT solved FROM puzzle_attempts WHERE user_id = $1 AND puzzle_date = $2`,
      [userId, puzzleDate],
    );
    return Boolean(res.rows[0]?.solved);
  }

  async recordPuzzleSolve(userId: string, puzzleId: string, puzzleDate: string) {
    const client = await pool!.connect();
    try {
      await client.query('BEGIN');
      const existing = await client.query(
        `SELECT solved FROM puzzle_attempts WHERE user_id = $1 AND puzzle_date = $2 FOR UPDATE`,
        [userId, puzzleDate],
      );
      const userRes = await client.query('SELECT * FROM users WHERE id = $1 FOR UPDATE', [userId]);
      const user = rowToUser(userRes.rows[0]);

      if (existing.rows[0]?.solved) {
        await client.query('COMMIT');
        return {
          alreadySolved: true,
          puzzleStreak: user.puzzleStreak,
          bestPuzzleStreak: user.bestPuzzleStreak,
        };
      }

      await client.query(
        `INSERT INTO puzzle_attempts (user_id, puzzle_id, puzzle_date, solved, attempts, solved_at)
         VALUES ($1, $2, $3, TRUE, 1, NOW())
         ON CONFLICT (user_id, puzzle_date) DO UPDATE SET
           solved = TRUE,
           attempts = puzzle_attempts.attempts + 1,
           solved_at = NOW()`,
        [userId, puzzleId, puzzleDate],
      );

      const yesterday = getYesterdayUtcDate(puzzleDate);
      const nextStreak = user.lastPuzzleDate === yesterday ? user.puzzleStreak + 1 : 1;
      const nextBest = Math.max(user.bestPuzzleStreak, nextStreak);

      await client.query(
        `UPDATE users SET puzzle_streak = $1, best_puzzle_streak = $2, last_puzzle_date = $3 WHERE id = $4`,
        [nextStreak, nextBest, puzzleDate, userId],
      );

      await client.query('COMMIT');
      return { alreadySolved: false, puzzleStreak: nextStreak, bestPuzzleStreak: nextBest };
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }

  async createGame(params: SaveGameParams): Promise<void> {
    await pool!.query(
      `INSERT INTO games (id, room_code, mode, status, time_control_id, initial_ms, increment_ms,
        rated, white_user_id, black_user_id, fen, white_ms, black_ms)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)
       ON CONFLICT (id) DO NOTHING`,
      [
        params.id, params.roomCode, params.mode, params.status, params.timeControlId,
        params.initialMs, params.incrementMs, params.rated, params.whiteUserId,
        params.blackUserId, params.fen, params.whiteMs, params.blackMs,
      ],
    );
  }

  async markGameStarted(gameId: string, whiteUserId: string, blackUserId: string): Promise<void> {
    await pool!.query(
      `UPDATE games SET status = 'active', white_user_id = $2, black_user_id = $3, started_at = NOW() WHERE id = $1`,
      [gameId, whiteUserId, blackUserId],
    );
  }

  async recordGameMove(gameId: string, move: MoveRecord, fenAfter: string, whiteMs: number, blackMs: number): Promise<void> {
    await pool!.query(
      `INSERT INTO game_moves (game_id, ply, color, san, uci, from_sq, to_sq, promotion, captured, fen_after, white_ms, black_ms)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)
       ON CONFLICT (game_id, ply) DO NOTHING`,
      [
        gameId, move.ply, move.color, move.san, move.uci, move.from, move.to,
        move.promotion ?? null, move.captured ?? null, fenAfter, Math.round(whiteMs), Math.round(blackMs),
      ],
    );
    await pool!.query(
      `UPDATE games SET fen = $2, white_ms = $3, black_ms = $4 WHERE id = $1`,
      [gameId, fenAfter, Math.round(whiteMs), Math.round(blackMs)],
    );
  }

  async finishGameAndApplyElo(params: FinishGameParams, whiteUserId: string | null, blackUserId: string | null): Promise<void> {
    const client = await pool!.connect();
    try {
      await client.query('BEGIN');
      await client.query(
        `UPDATE games SET
          status = $2, fen = $3, pgn = $4, white_ms = $5, black_ms = $6,
          winner = $7, result_reason = $8, white_delta = $9, black_delta = $10, ended_at = NOW()
         WHERE id = $1`,
        [
          params.id, params.status, params.fen, params.pgn, Math.round(params.whiteMs),
          Math.round(params.blackMs), params.winner, params.resultReason,
          params.whiteDelta, params.blackDelta,
        ],
      );

      if (params.status === 'finished' && params.winner) {
        if (whiteUserId) {
          const d = params.whiteDelta ?? 0;
          await client.query(
            `UPDATE users SET
              rating = GREATEST(100, rating + $2),
              peak_rating = GREATEST(peak_rating, rating + $2),
              wins = wins + $3,
              losses = losses + $4,
              draws = draws + $5
             WHERE id = $1`,
            [whiteUserId, d, params.winner === 'w' ? 1 : 0, params.winner === 'b' ? 1 : 0, params.winner === 'draw' ? 1 : 0],
          );
        }
        if (blackUserId) {
          const d = params.blackDelta ?? 0;
          await client.query(
            `UPDATE users SET
              rating = GREATEST(100, rating + $2),
              peak_rating = GREATEST(peak_rating, rating + $2),
              wins = wins + $3,
              losses = losses + $4,
              draws = draws + $5
             WHERE id = $1`,
            [blackUserId, d, params.winner === 'b' ? 1 : 0, params.winner === 'w' ? 1 : 0, params.winner === 'draw' ? 1 : 0],
          );
        }
      }
      await client.query('COMMIT');
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }

  async getRecentGamesForUser(userId: string, limit = 20): Promise<CompletedGameSummary[]> {
    const res = await pool!.query(
      `SELECT g.id, g.mode, g.time_control_id, g.white_user_id, g.black_user_id,
              g.winner, g.result_reason, g.white_delta, g.black_delta, g.pgn, g.ended_at,
              uw.first_name AS w_first, uw.last_name AS w_last, uw.rating AS w_rating,
              ub.first_name AS b_first, ub.last_name AS b_last, ub.rating AS b_rating,
              (SELECT COUNT(*) FROM game_moves gm WHERE gm.game_id = g.id) AS move_count
       FROM games g
       LEFT JOIN users uw ON uw.id = g.white_user_id
       LEFT JOIN users ub ON ub.id = g.black_user_id
       WHERE g.status = 'finished' AND (g.white_user_id = $1 OR g.black_user_id = $1)
       ORDER BY g.ended_at DESC
       LIMIT $2`,
      [userId, limit],
    );

    return res.rows.map((r) => {
      const isWhite = r.white_user_id === userId;
      const oppName = isWhite
        ? [r.b_first, r.b_last].filter(Boolean).join(' ') || 'Opponent'
        : [r.w_first, r.w_last].filter(Boolean).join(' ') || 'Opponent';
      const oppRating = Number(isWhite ? r.b_rating ?? DEFAULT_RATING : r.w_rating ?? DEFAULT_RATING);
      const winner = r.winner as PieceColor | 'draw';
      const result: 'win' | 'loss' | 'draw' =
        winner === 'draw' ? 'draw' : (winner === 'w') === isWhite ? 'win' : 'loss';
      return {
        id: String(r.id),
        mode: r.mode as 'online' | 'friend',
        timeControlId: String(r.time_control_id),
        opponentName: oppName,
        opponentRating: oppRating,
        playerColor: isWhite ? 'w' : 'b',
        result,
        reason: String(r.result_reason ?? 'resign') as GameResultReason,
        ratingDelta: Number(isWhite ? r.white_delta ?? 0 : r.black_delta ?? 0),
        moveCount: Number(r.move_count ?? 0),
        pgn: String(r.pgn ?? ''),
        endedAt: new Date(String(r.ended_at)).toISOString(),
      };
    });
  }

  async getGameDetail(gameId: string) {
    const g = await pool!.query('SELECT * FROM games WHERE id = $1', [gameId]);
    if (!g.rows[0]) return null;
    const m = await pool!.query('SELECT * FROM game_moves WHERE game_id = $1 ORDER BY ply ASC', [gameId]);
    return {
      id: String(g.rows[0].id),
      pgn: String(g.rows[0].pgn ?? ''),
      fen: String(g.rows[0].fen),
      winner: g.rows[0].winner as PieceColor | 'draw' | null,
      resultReason: g.rows[0].result_reason ? String(g.rows[0].result_reason) : null,
      moves: m.rows.map((r) => ({
        ply: Number(r.ply),
        san: String(r.san),
        uci: String(r.uci),
        from: String(r.from_sq),
        to: String(r.to_sq),
        fen: String(r.fen_after),
        color: String(r.color) as PieceColor,
        captured: r.captured ? String(r.captured) : undefined,
        promotion: r.promotion ? (String(r.promotion) as MoveRecord['promotion']) : undefined,
        playedAt: new Date(String(r.played_at)).getTime(),
        whiteMs: Number(r.white_ms),
        blackMs: Number(r.black_ms),
      })),
    };
  }
}

// ---------------------------------------------------------------------------
// In-Memory Fallback (for instant zero-DB local development & unit tests)
// ---------------------------------------------------------------------------

interface StoredGame {
  meta: SaveGameParams;
  moves: MoveRecord[];
  pgn: string;
  winner: PieceColor | 'draw' | null;
  resultReason: GameResultReason | null;
  whiteDelta: number | null;
  blackDelta: number | null;
  endedAt: string | null;
}

export class MemoryRepository implements IRepository {
  private usersById = new Map<string, UserProfile>();
  private userIdByTgId = new Map<number, string>();
  private friendships = new Map<string, Set<string>>();
  private games = new Map<string, StoredGame>();
  private puzzlesSolved = new Map<string, Set<string>>(); // userId -> set of YYYY-MM-DD
  private chargeIds = new Set<string>();

  async upsertTelegramUser(tgUser: TelegramInitUser): Promise<UserProfile> {
    const existingId = this.userIdByTgId.get(tgUser.id);
    if (existingId) {
      const u = this.usersById.get(existingId)!;
      u.username = tgUser.username ?? null;
      u.firstName = tgUser.first_name.slice(0, 64);
      u.lastName = tgUser.last_name ? tgUser.last_name.slice(0, 64) : null;
      if (tgUser.photo_url) u.photoUrl = tgUser.photo_url;
      return structuredClone(u);
    }
    const id = crypto.randomUUID();
    const user: UserProfile = {
      id,
      telegramId: tgUser.id,
      username: tgUser.username ?? null,
      firstName: tgUser.first_name.slice(0, 64),
      lastName: tgUser.last_name ? tgUser.last_name.slice(0, 64) : null,
      photoUrl: tgUser.photo_url ?? null,
      rating: DEFAULT_RATING,
      peakRating: DEFAULT_RATING,
      wins: 0,
      losses: 0,
      draws: 0,
      puzzleStreak: 0,
      bestPuzzleStreak: 0,
      lastPuzzleDate: null,
      language: tgUser.language_code?.startsWith('hi') ? 'hi' : 'en',
      boardTheme: 'royal-walnut',
      pieceSet: 'staunton',
      unlockedItems: [...DEFAULT_UNLOCKED_ITEMS],
      soundEnabled: true,
      createdAt: new Date().toISOString(),
    };
    this.usersById.set(id, user);
    this.userIdByTgId.set(tgUser.id, id);
    return structuredClone(user);
  }

  async getUserById(id: string): Promise<UserProfile | null> {
    const u = this.usersById.get(id);
    return u ? structuredClone(u) : null;
  }

  async updateUserPreferences(
    userId: string,
    patch: Partial<{ language: Language; boardTheme: BoardThemeId; pieceSet: PieceSetId; soundEnabled: boolean }>,
  ): Promise<UserProfile> {
    const u = this.usersById.get(userId);
    if (!u) throw new Error('User not found');
    if (patch.language) u.language = patch.language;
    if (patch.boardTheme && u.unlockedItems.includes(`board:${patch.boardTheme}`)) u.boardTheme = patch.boardTheme;
    if (patch.pieceSet && u.unlockedItems.includes(`piece:${patch.pieceSet}`)) u.pieceSet = patch.pieceSet;
    if (typeof patch.soundEnabled === 'boolean') u.soundEnabled = patch.soundEnabled;
    return structuredClone(u);
  }

  async unlockItemWithPurchase(params: {
    userId: string;
    itemId: string;
    starAmount: number;
    chargeId: string;
    invoicePayload: string;
  }): Promise<UserProfile> {
    const u = this.usersById.get(params.userId);
    if (!u) throw new Error('User not found');
    if (!this.chargeIds.has(params.chargeId)) {
      this.chargeIds.add(params.chargeId);
      if (!u.unlockedItems.includes(params.itemId)) u.unlockedItems.push(params.itemId);
    }
    return structuredClone(u);
  }

  async addFriendship(userIdA: string, userIdB: string): Promise<void> {
    if (userIdA === userIdB) return;
    if (!this.friendships.has(userIdA)) this.friendships.set(userIdA, new Set());
    if (!this.friendships.has(userIdB)) this.friendships.set(userIdB, new Set());
    this.friendships.get(userIdA)!.add(userIdB);
    this.friendships.get(userIdB)!.add(userIdA);
  }

  async getLeaderboard(scope: 'global' | 'friends', userId: string, limit = 50): Promise<LeaderboardEntry[]> {
    const friendSet = this.friendships.get(userId) ?? new Set<string>();
    const list = [...this.usersById.values()]
      .filter((u) => scope === 'global' || u.id === userId || friendSet.has(u.id))
      .sort((a, b) => b.rating - a.rating || b.wins - a.wins)
      .slice(0, limit);
    return list.map((u, idx) => ({
      rank: idx + 1,
      id: u.id,
      telegramId: u.telegramId,
      displayName: [u.firstName, u.lastName].filter(Boolean).join(' '),
      username: u.username,
      photoUrl: u.photoUrl,
      rating: u.rating,
      wins: u.wins,
      losses: u.losses,
      draws: u.draws,
      puzzleStreak: u.puzzleStreak,
    }));
  }

  async hasSolvedPuzzle(userId: string, puzzleDate: string): Promise<boolean> {
    return this.puzzlesSolved.get(userId)?.has(puzzleDate) ?? false;
  }

  async recordPuzzleSolve(userId: string, _puzzleId: string, puzzleDate = getTodayUtcDate()) {
    const u = this.usersById.get(userId);
    if (!u) throw new Error('User not found');
    const set = this.puzzlesSolved.get(userId) ?? new Set<string>();
    if (set.has(puzzleDate)) {
      return { alreadySolved: true, puzzleStreak: u.puzzleStreak, bestPuzzleStreak: u.bestPuzzleStreak };
    }
    set.add(puzzleDate);
    this.puzzlesSolved.set(userId, set);
    const yesterday = getYesterdayUtcDate(puzzleDate);
    u.puzzleStreak = u.lastPuzzleDate === yesterday ? u.puzzleStreak + 1 : 1;
    u.bestPuzzleStreak = Math.max(u.bestPuzzleStreak, u.puzzleStreak);
    u.lastPuzzleDate = puzzleDate;
    return { alreadySolved: false, puzzleStreak: u.puzzleStreak, bestPuzzleStreak: u.bestPuzzleStreak };
  }

  async createGame(params: SaveGameParams): Promise<void> {
    if (!this.games.has(params.id)) {
      this.games.set(params.id, {
        meta: { ...params },
        moves: [],
        pgn: '',
        winner: null,
        resultReason: null,
        whiteDelta: null,
        blackDelta: null,
        endedAt: null,
      });
    }
  }

  async markGameStarted(gameId: string, whiteUserId: string, blackUserId: string): Promise<void> {
    const g = this.games.get(gameId);
    if (g) {
      g.meta.status = 'active';
      g.meta.whiteUserId = whiteUserId;
      g.meta.blackUserId = blackUserId;
    }
  }

  async recordGameMove(gameId: string, move: MoveRecord, fenAfter: string, whiteMs: number, blackMs: number): Promise<void> {
    const g = this.games.get(gameId);
    if (!g) return;
    g.moves.push(move);
    g.meta.fen = fenAfter;
    g.meta.whiteMs = whiteMs;
    g.meta.blackMs = blackMs;
  }

  async finishGameAndApplyElo(params: FinishGameParams, whiteUserId: string | null, blackUserId: string | null): Promise<void> {
    const g = this.games.get(params.id);
    if (g) {
      g.meta.status = params.status;
      g.meta.fen = params.fen;
      g.pgn = params.pgn;
      g.meta.whiteMs = params.whiteMs;
      g.meta.blackMs = params.blackMs;
      g.winner = params.winner;
      g.resultReason = params.resultReason;
      g.whiteDelta = params.whiteDelta;
      g.blackDelta = params.blackDelta;
      g.endedAt = new Date().toISOString();
    }
    if (params.status === 'finished' && params.winner) {
      if (whiteUserId) {
        const w = this.usersById.get(whiteUserId);
        if (w) {
          w.rating = Math.max(100, w.rating + (params.whiteDelta ?? 0));
          w.peakRating = Math.max(w.peakRating, w.rating);
          if (params.winner === 'w') w.wins += 1;
          else if (params.winner === 'b') w.losses += 1;
          else w.draws += 1;
        }
      }
      if (blackUserId) {
        const b = this.usersById.get(blackUserId);
        if (b) {
          b.rating = Math.max(100, b.rating + (params.blackDelta ?? 0));
          b.peakRating = Math.max(b.peakRating, b.rating);
          if (params.winner === 'b') b.wins += 1;
          else if (params.winner === 'w') b.losses += 1;
          else b.draws += 1;
        }
      }
    }
  }

  async getRecentGamesForUser(userId: string, limit = 20): Promise<CompletedGameSummary[]> {
    return [...this.games.values()]
      .filter((g) => g.meta.status === 'finished' && (g.meta.whiteUserId === userId || g.meta.blackUserId === userId))
      .sort((a, b) => (b.endedAt ?? '').localeCompare(a.endedAt ?? ''))
      .slice(0, limit)
      .map((g) => {
        const isWhite = g.meta.whiteUserId === userId;
        const oppId = isWhite ? g.meta.blackUserId : g.meta.whiteUserId;
        const opp = oppId ? this.usersById.get(oppId) : null;
        const winner = g.winner ?? 'draw';
        const result: 'win' | 'loss' | 'draw' =
          winner === 'draw' ? 'draw' : (winner === 'w') === isWhite ? 'win' : 'loss';
        return {
          id: g.meta.id,
          mode: g.meta.mode,
          timeControlId: g.meta.timeControlId,
          opponentName: opp ? [opp.firstName, opp.lastName].filter(Boolean).join(' ') : 'Opponent',
          opponentRating: opp?.rating ?? DEFAULT_RATING,
          playerColor: isWhite ? 'w' : 'b',
          result,
          reason: g.resultReason ?? 'resign',
          ratingDelta: isWhite ? (g.whiteDelta ?? 0) : (g.blackDelta ?? 0),
          moveCount: g.moves.length,
          pgn: g.pgn,
          endedAt: g.endedAt ?? new Date().toISOString(),
        };
      });
  }

  async getGameDetail(gameId: string) {
    const g = this.games.get(gameId);
    if (!g) return null;
    return {
      id: g.meta.id,
      pgn: g.pgn,
      fen: g.meta.fen,
      winner: g.winner,
      resultReason: g.resultReason,
      moves: g.moves,
    };
  }
}

let activeRepo: IRepository | null = null;

export function createRepository(usePostgres: boolean): IRepository {
  activeRepo = usePostgres ? new PostgresRepository() : new MemoryRepository();
  return activeRepo;
}

export function getRepo(): IRepository {
  if (!activeRepo) {
    activeRepo = new MemoryRepository();
  }
  return activeRepo;
}
