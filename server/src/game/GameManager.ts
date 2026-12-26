import crypto from 'node:crypto';
import { Chess } from 'chess.js';
import {
  TIME_CONTROL_MAP,
  calculateEloDelta,
  detectGameOver,
  type GameResultReason,
  type MoveRecord,
  type OnlineGameState,
  type PieceColor,
  type PlayerSummary,
  type PromotionPiece,
  type TimeControl,
  type UserProfile,
} from '@shatranj/shared';
import { getRepo } from '../db/repo.js';

export interface ActiveGame {
  id: string;
  roomCode: string;
  mode: 'online' | 'friend';
  status: 'waiting' | 'active' | 'finished' | 'aborted';
  timeControl: TimeControl;
  rated: boolean;
  chess: Chess;
  white: PlayerSummary | null;
  black: PlayerSummary | null;
  whiteMs: number;
  blackMs: number;
  lastMoveAt: number | null;
  moves: MoveRecord[];
  winner: PieceColor | 'draw' | null;
  resultReason: GameResultReason | null;
  drawOfferBy: PieceColor | null;
  rematchVotes: Set<PieceColor>;
  ratingDelta: { white: number; black: number } | null;
  connected: { white: boolean; black: boolean };
  nextGameId: string | null;
  createdAt: number;
  notifyTimer?: NodeJS.Timeout;
  finishedAt?: number;
}

export interface GameManagerCallbacks {
  onStateChange: (game: ActiveGame, state: OnlineGameState) => void;
  onRematchReady: (oldGameId: string, newGame: ActiveGame) => void;
  onTurnNotify?: (recipientTelegramId: number, opponentName: string, roomCode: string, lastMoveSan: string) => void;
  onInviteCreated?: (roomCode: string) => void;
}

export function userToPlayerSummary(user: UserProfile): PlayerSummary {
  return {
    id: user.id,
    telegramId: user.telegramId,
    displayName: [user.firstName, user.lastName].filter(Boolean).join(' '),
    username: user.username,
    photoUrl: user.photoUrl,
    rating: user.rating,
  };
}

const ROOM_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function generateRoomCode(): string {
  let code = '';
  const bytes = crypto.randomBytes(6);
  for (let i = 0; i < 6; i++) {
    code += ROOM_ALPHABET[bytes[i] % ROOM_ALPHABET.length];
  }
  return code;
}

export class GameManager {
  private readonly games = new Map<string, ActiveGame>();
  private readonly roomToGameId = new Map<string, string>();
  private readonly userActiveGame = new Map<string, string>();
  private readonly tickInterval: NodeJS.Timeout;

  constructor(private readonly callbacks: GameManagerCallbacks) {
    // Check server-authoritative clocks every 250ms
    this.tickInterval = setInterval(() => this.checkClocks(), 250);
    this.tickInterval.unref?.();
  }

  stop() {
    clearInterval(this.tickInterval);
    for (const g of this.games.values()) {
      if (g.notifyTimer) clearTimeout(g.notifyTimer);
    }
  }

  getGame(gameId: string): ActiveGame | undefined {
    return this.games.get(gameId);
  }

  getGameByRoomCode(roomCode: string): ActiveGame | undefined {
    const id = this.roomToGameId.get(roomCode.trim().toUpperCase());
    return id ? this.games.get(id) : undefined;
  }

  getActiveGameIdForUser(userId: string): string | null {
    const id = this.userActiveGame.get(userId);
    if (!id) return null;
    const g = this.games.get(id);
    if (!g || g.status === 'finished' || g.status === 'aborted') {
      this.userActiveGame.delete(userId);
      return null;
    }
    return g.id;
  }

  serialize(game: ActiveGame, now = Date.now()): OnlineGameState {
    let whiteMs = game.whiteMs;
    let blackMs = game.blackMs;

    // Clocks start running once at least 1 move has been played (prevents instant unfair loss on load)
    if (game.status === 'active' && game.lastMoveAt !== null && game.moves.length >= 1) {
      const elapsed = Math.max(0, now - game.lastMoveAt);
      if (game.chess.turn() === 'w') {
        whiteMs = Math.max(0, whiteMs - elapsed);
      } else {
        blackMs = Math.max(0, blackMs - elapsed);
      }
    }

    const last = game.moves.length > 0 ? game.moves[game.moves.length - 1] : null;
    return {
      id: game.id,
      roomCode: game.roomCode,
      mode: game.mode,
      status: game.status,
      timeControl: game.timeControl,
      fen: game.chess.fen(),
      turn: game.chess.turn(),
      white: game.white,
      black: game.black,
      whiteMs: Math.round(whiteMs),
      blackMs: Math.round(blackMs),
      serverNow: now,
      lastMoveAt: game.lastMoveAt,
      moves: game.moves,
      winner: game.winner,
      resultReason: game.resultReason,
      drawOfferBy: game.drawOfferBy,
      rematchVotes: [...game.rematchVotes],
      ratingDelta: game.ratingDelta,
      rated: game.rated,
      lastMove: last ? { from: last.from, to: last.to } : null,
      inCheck: game.chess.inCheck(),
      connected: { ...game.connected },
      nextGameId: game.nextGameId,
    };
  }

  private createUniqueRoomCode(): string {
    for (let i = 0; i < 16; i++) {
      const code = generateRoomCode();
      if (!this.roomToGameId.has(code)) return code;
    }
    return generateRoomCode() + crypto.randomInt(10, 99);
  }

  async createMatchedGame(p1: PlayerSummary, p2: PlayerSummary, timeControlId: TimeControl['id']): Promise<ActiveGame> {
    const tc = TIME_CONTROL_MAP[timeControlId] ?? TIME_CONTROL_MAP['3+2'];
    const p1IsWhite = crypto.randomInt(0, 2) === 0;
    const white = p1IsWhite ? p1 : p2;
    const black = p1IsWhite ? p2 : p1;
    const id = crypto.randomUUID();
    const roomCode = this.createUniqueRoomCode();
    const chess = new Chess();

    const game: ActiveGame = {
      id,
      roomCode,
      mode: 'online',
      status: 'active',
      timeControl: tc,
      rated: true,
      chess,
      white,
      black,
      whiteMs: tc.initialMs,
      blackMs: tc.initialMs,
      lastMoveAt: Date.now(),
      moves: [],
      winner: null,
      resultReason: null,
      drawOfferBy: null,
      rematchVotes: new Set(),
      ratingDelta: null,
      connected: { white: true, black: true },
      nextGameId: null,
      createdAt: Date.now(),
    };

    this.games.set(id, game);
    this.roomToGameId.set(roomCode, id);
    this.userActiveGame.set(white.id, id);
    this.userActiveGame.set(black.id, id);

    await getRepo().createGame({
      id,
      roomCode,
      mode: 'online',
      status: 'active',
      timeControlId: tc.id,
      initialMs: tc.initialMs,
      incrementMs: tc.incrementMs,
      rated: true,
      whiteUserId: white.id,
      blackUserId: black.id,
      fen: chess.fen(),
      whiteMs: tc.initialMs,
      blackMs: tc.initialMs,
    });
    await getRepo().markGameStarted(id, white.id, black.id);

    this.emit(game);
    return game;
  }

  async createFriendRoom(
    host: PlayerSummary,
    timeControlId: TimeControl['id'],
    colorPref: PieceColor | 'random' = 'random',
  ): Promise<ActiveGame> {
    const tc = TIME_CONTROL_MAP[timeControlId] ?? TIME_CONTROL_MAP['5+0'];
    const hostColor: PieceColor = colorPref === 'random'
      ? (crypto.randomInt(0, 2) === 0 ? 'w' : 'b')
      : colorPref;
    const id = crypto.randomUUID();
    const roomCode = this.createUniqueRoomCode();
    const chess = new Chess();

    const game: ActiveGame = {
      id,
      roomCode,
      mode: 'friend',
      status: 'waiting',
      timeControl: tc,
      rated: true,
      chess,
      white: hostColor === 'w' ? host : null,
      black: hostColor === 'b' ? host : null,
      whiteMs: tc.initialMs,
      blackMs: tc.initialMs,
      lastMoveAt: null,
      moves: [],
      winner: null,
      resultReason: null,
      drawOfferBy: null,
      rematchVotes: new Set(),
      ratingDelta: null,
      connected: { white: hostColor === 'w', black: hostColor === 'b' },
      nextGameId: null,
      createdAt: Date.now(),
    };

    this.games.set(id, game);
    this.roomToGameId.set(roomCode, id);
    this.userActiveGame.set(host.id, id);

    await getRepo().createGame({
      id,
      roomCode,
      mode: 'friend',
      status: 'waiting',
      timeControlId: tc.id,
      initialMs: tc.initialMs,
      incrementMs: tc.incrementMs,
      rated: true,
      whiteUserId: game.white?.id ?? null,
      blackUserId: game.black?.id ?? null,
      fen: chess.fen(),
      whiteMs: tc.initialMs,
      blackMs: tc.initialMs,
    });

    this.emit(game);
    this.callbacks.onInviteCreated?.(roomCode);
    return game;
  }

  async joinFriendRoom(roomCode: string, joiner: PlayerSummary): Promise<ActiveGame> {
    const game = this.getGameByRoomCode(roomCode);
    if (!game) throw new Error('Room not found');

    // Reconnect if already part of the game
    if (game.white?.id === joiner.id) {
      game.connected.white = true;
      if (game.status === 'waiting') {
        throw new Error('This is your own room! Share the code or open in an Incognito window to test.');
      }
      this.emit(game);
      return game;
    }
    if (game.black?.id === joiner.id) {
      game.connected.black = true;
      if (game.status === 'waiting') {
        throw new Error('This is your own room! Share the code or open in an Incognito window to test.');
      }
      this.emit(game);
      return game;
    }

    if (game.status !== 'waiting') {
      throw new Error('Room is already full or finished');
    }

    if (!game.white) {
      game.white = joiner;
      game.connected.white = true;
    } else if (!game.black) {
      game.black = joiner;
      game.connected.black = true;
    } else {
      throw new Error('Room is full');
    }

    game.status = 'active';
    game.lastMoveAt = Date.now();
    this.userActiveGame.set(joiner.id, game.id);

    await getRepo().markGameStarted(game.id, game.white!.id, game.black!.id);
    await getRepo().addFriendship(game.white!.id, game.black!.id);

    this.emit(game);
    return game;
  }

  cancelWaitingRoom(gameId: string, userId: string): boolean {
    const game = this.games.get(gameId);
    if (!game || game.status !== 'waiting') return false;
    const isOwner = game.white?.id === userId || game.black?.id === userId;
    if (!isOwner) return false;

    this.games.delete(game.id);
    this.roomToGameId.delete(game.roomCode);
    this.userActiveGame.delete(userId);
    return true;
  }

  setConnectionStatus(userId: string, connected: boolean) {
    const gameId = this.userActiveGame.get(userId);
    if (!gameId) return;
    const game = this.games.get(gameId);
    if (!game || game.status === 'finished') return;

    let changed = false;
    if (game.white?.id === userId && game.connected.white !== connected) {
      game.connected.white = connected;
      changed = true;
    }
    if (game.black?.id === userId && game.connected.black !== connected) {
      game.connected.black = connected;
      changed = true;
    }
    if (changed) this.emit(game);
  }

  private getPlayerColor(game: ActiveGame, userId: string): PieceColor | null {
    if (game.white?.id === userId) return 'w';
    if (game.black?.id === userId) return 'b';
    return null;
  }

  async makeMove(
    gameId: string,
    userId: string,
    from: string,
    to: string,
    promotion?: PromotionPiece,
  ): Promise<OnlineGameState> {
    const game = this.games.get(gameId);
    if (!game) throw new Error('Game not found');
    if (game.status !== 'active') throw new Error('Game is not active');

    const playerColor = this.getPlayerColor(game, userId);
    if (!playerColor) throw new Error('You are not a player in this game');
    if (game.chess.turn() !== playerColor) throw new Error('Not your turn');

    const now = Date.now();

    // Update authoritative clock before applying move
    if (game.lastMoveAt !== null && game.moves.length >= 1) {
      const elapsed = Math.max(0, now - game.lastMoveAt);
      if (playerColor === 'w') {
        game.whiteMs -= elapsed;
        if (game.whiteMs <= 0) {
          game.whiteMs = 0;
          await this.finishGame(game, 'b', 'timeout');
          throw new Error('Flag fell — time out');
        }
      } else {
        game.blackMs -= elapsed;
        if (game.blackMs <= 0) {
          game.blackMs = 0;
          await this.finishGame(game, 'w', 'timeout');
          throw new Error('Flag fell — time out');
        }
      }
    }

    // Strictly validate move using chess.js (v1+ throws on invalid moves)
    let moveResult;
    try {
      moveResult = game.chess.move({
        from: from.toLowerCase(),
        to: to.toLowerCase(),
        promotion,
      });
    } catch {
      throw new Error('Illegal move');
    }
    if (!moveResult) throw new Error('Illegal move');

    // Add increment after legal move
    if (playerColor === 'w') {
      game.whiteMs += game.timeControl.incrementMs;
    } else {
      game.blackMs += game.timeControl.incrementMs;
    }

    game.lastMoveAt = now;
    game.drawOfferBy = null; // Clear any pending draw offer on move

    const record: MoveRecord = {
      ply: game.moves.length + 1,
      san: moveResult.san,
      uci: `${moveResult.from}${moveResult.to}${moveResult.promotion ?? ''}`,
      from: moveResult.from,
      to: moveResult.to,
      fen: game.chess.fen(),
      color: playerColor,
      captured: moveResult.captured,
      promotion: moveResult.promotion as PromotionPiece | undefined,
      playedAt: now,
      whiteMs: Math.round(game.whiteMs),
      blackMs: Math.round(game.blackMs),
    };
    game.moves.push(record);

    await getRepo().recordGameMove(game.id, record, game.chess.fen(), game.whiteMs, game.blackMs);

    const over = detectGameOver(game.chess);
    if (over) {
      await this.finishGame(game, over.winner, over.reason);
    } else {
      this.scheduleTurnNotification(game, playerColor, moveResult.san);
      this.emit(game, now);
    }

    return this.serialize(game, now);
  }

  private scheduleTurnNotification(game: ActiveGame, moverColor: PieceColor, lastMoveSan: string) {
    if (game.notifyTimer) clearTimeout(game.notifyTimer);
    if (!this.callbacks.onTurnNotify) return;

    const recipient = moverColor === 'w' ? game.black : game.white;
    const mover = moverColor === 'w' ? game.white : game.black;
    const recipientConnected = moverColor === 'w' ? game.connected.black : game.connected.white;

    if (!recipient || !mover) return;
    // Only notify if recipient is disconnected or in slower friend/rapid games after 6 seconds
    const delayMs = recipientConnected ? 20_000 : 5_000;
    const expectedPly = game.moves.length;

    game.notifyTimer = setTimeout(() => {
      if (game.status !== 'active' || game.moves.length !== expectedPly) return;
      const stillDisconnected = moverColor === 'w' ? !game.connected.black : !game.connected.white;
      if (stillDisconnected && recipient.telegramId > 0) {
        this.callbacks.onTurnNotify?.(recipient.telegramId, mover.displayName, game.roomCode, lastMoveSan);
      }
    }, delayMs);
    game.notifyTimer.unref?.();
  }

  async resign(gameId: string, userId: string) {
    const game = this.games.get(gameId);
    if (!game || game.status !== 'active') throw new Error('Game not active');
    const color = this.getPlayerColor(game, userId);
    if (!color) throw new Error('Not a player');
    const winner: PieceColor = color === 'w' ? 'b' : 'w';
    await this.finishGame(game, winner, 'resign');
  }

  offerDraw(gameId: string, userId: string) {
    const game = this.games.get(gameId);
    if (!game || game.status !== 'active') throw new Error('Game not active');
    const color = this.getPlayerColor(game, userId);
    if (!color) throw new Error('Not a player');
    game.drawOfferBy = color;
    this.emit(game);
  }

  async respondDraw(gameId: string, userId: string, accept: boolean) {
    const game = this.games.get(gameId);
    if (!game || game.status !== 'active') throw new Error('Game not active');
    const color = this.getPlayerColor(game, userId);
    if (!color) throw new Error('Not a player');
    if (!game.drawOfferBy || game.drawOfferBy === color) {
      throw new Error('No pending draw offer from opponent');
    }
    if (accept) {
      await this.finishGame(game, 'draw', 'draw_agreement');
    } else {
      game.drawOfferBy = null;
      this.emit(game);
    }
  }

  async requestRematch(gameId: string, userId: string) {
    const game = this.games.get(gameId);
    if (!game || game.status !== 'finished') throw new Error('Game is not finished');
    if (game.nextGameId) return;
    const color = this.getPlayerColor(game, userId);
    if (!color) throw new Error('Not a player');

    game.rematchVotes.add(color);
    this.emit(game);

    if (game.rematchVotes.has('w') && game.rematchVotes.has('b') && game.white && game.black) {
      // Swap colors on rematch
      const newId = crypto.randomUUID();
      const roomCode = this.createUniqueRoomCode();
      const chess = new Chess();
      const newGame: ActiveGame = {
        id: newId,
        roomCode,
        mode: game.mode,
        status: 'active',
        timeControl: game.timeControl,
        rated: game.rated,
        chess,
        white: game.black,
        black: game.white,
        whiteMs: game.timeControl.initialMs,
        blackMs: game.timeControl.initialMs,
        lastMoveAt: Date.now(),
        moves: [],
        winner: null,
        resultReason: null,
        drawOfferBy: null,
        rematchVotes: new Set(),
        ratingDelta: null,
        connected: { white: true, black: true },
        nextGameId: null,
        createdAt: Date.now(),
      };
      game.nextGameId = newId;
      this.games.set(newId, newGame);
      this.roomToGameId.set(roomCode, newId);
      this.userActiveGame.set(newGame.white!.id, newId);
      this.userActiveGame.set(newGame.black!.id, newId);

      await getRepo().createGame({
        id: newId,
        roomCode,
        mode: newGame.mode,
        status: 'active',
        timeControlId: newGame.timeControl.id,
        initialMs: newGame.timeControl.initialMs,
        incrementMs: newGame.timeControl.incrementMs,
        rated: newGame.rated,
        whiteUserId: newGame.white!.id,
        blackUserId: newGame.black!.id,
        fen: chess.fen(),
        whiteMs: newGame.whiteMs,
        blackMs: newGame.blackMs,
      });
      await getRepo().markGameStarted(newId, newGame.white!.id, newGame.black!.id);

      this.emit(game);
      this.callbacks.onRematchReady(game.id, newGame);
      this.emit(newGame);
    }
  }

  private async finishGame(game: ActiveGame, winner: PieceColor | 'draw', reason: GameResultReason) {
    if (game.status === 'finished') return;
    if (game.notifyTimer) clearTimeout(game.notifyTimer);

    game.status = 'finished';
    game.winner = winner;
    game.resultReason = reason;
    game.drawOfferBy = null;
    game.finishedAt = Date.now();

    let whiteDelta = 0;
    let blackDelta = 0;
    if (game.rated && game.white && game.black && game.moves.length >= 2) {
      const wScore: 0 | 0.5 | 1 = winner === 'w' ? 1 : winner === 'draw' ? 0.5 : 0;
      const bScore: 0 | 0.5 | 1 = winner === 'b' ? 1 : winner === 'draw' ? 0.5 : 0;
      whiteDelta = calculateEloDelta(game.white.rating, game.black.rating, wScore);
      blackDelta = calculateEloDelta(game.black.rating, game.white.rating, bScore);
      game.white.rating = Math.max(100, game.white.rating + whiteDelta);
      game.black.rating = Math.max(100, game.black.rating + blackDelta);
    } else if (game.rated && game.white && game.black && reason !== 'aborted') {
      // Even early resignations / mate apply delta if game started properly
      const wScore: 0 | 0.5 | 1 = winner === 'w' ? 1 : winner === 'draw' ? 0.5 : 0;
      const bScore: 0 | 0.5 | 1 = winner === 'b' ? 1 : winner === 'draw' ? 0.5 : 0;
      if (winner !== 'draw' || game.moves.length >= 2) {
        whiteDelta = calculateEloDelta(game.white.rating, game.black.rating, wScore);
        blackDelta = calculateEloDelta(game.black.rating, game.white.rating, bScore);
        game.white.rating = Math.max(100, game.white.rating + whiteDelta);
        game.black.rating = Math.max(100, game.black.rating + blackDelta);
      }
    }
    game.ratingDelta = { white: whiteDelta, black: blackDelta };

    if (game.white) this.userActiveGame.delete(game.white.id);
    if (game.black) this.userActiveGame.delete(game.black.id);

    await getRepo().finishGameAndApplyElo(
      {
        id: game.id,
        status: 'finished',
        fen: game.chess.fen(),
        pgn: game.chess.pgn(),
        whiteMs: game.whiteMs,
        blackMs: game.blackMs,
        winner,
        resultReason: reason,
        whiteDelta,
        blackDelta,
      },
      game.white?.id ?? null,
      game.black?.id ?? null,
    );

    this.emit(game);
  }

  private checkClocks() {
    const now = Date.now();
    for (const game of this.games.values()) {
      if (game.status === 'active' && game.lastMoveAt !== null && game.moves.length >= 1) {
        const elapsed = now - game.lastMoveAt;
        if (game.chess.turn() === 'w' && game.whiteMs - elapsed <= 0) {
          game.whiteMs = 0;
          void this.finishGame(game, 'b', 'timeout');
        } else if (game.chess.turn() === 'b' && game.blackMs - elapsed <= 0) {
          game.blackMs = 0;
          void this.finishGame(game, 'w', 'timeout');
        }
      } else if (game.status === 'finished' && game.finishedAt && now - game.finishedAt > 30 * 60_000) {
        // Evict finished games from RAM after 30 minutes (they remain persisted in PostgreSQL)
        this.games.delete(game.id);
        this.roomToGameId.delete(game.roomCode);
      } else if (game.status === 'waiting' && now - game.createdAt > 60 * 60_000) {
        this.games.delete(game.id);
        this.roomToGameId.delete(game.roomCode);
      }
    }
  }

  private emit(game: ActiveGame, now = Date.now()) {
    this.callbacks.onStateChange(game, this.serialize(game, now));
  }
}
