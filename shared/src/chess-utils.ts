import { Chess } from 'chess.js';
import type { GameResultReason, MoveAnalysis, PieceColor } from './types.js';

const PIECE_VALUES: Record<string, number> = {
  p: 1,
  n: 3,
  b: 3,
  r: 5,
  q: 9,
  k: 0,
};

export interface CapturedSummary {
  /** Pieces captured BY white (black pieces missing) */
  byWhite: string[];
  /** Pieces captured BY black (white pieces missing) */
  byBlack: string[];
  /** Positive means white is ahead in material */
  advantage: number;
}

const START_COUNTS: Record<string, number> = {
  p: 8,
  n: 2,
  b: 2,
  r: 2,
  q: 1,
};

export function getCapturedSummary(fen: string): CapturedSummary {
  const boardPart = fen.split(' ')[0] ?? '';
  const whiteCounts: Record<string, number> = { p: 0, n: 0, b: 0, r: 0, q: 0 };
  const blackCounts: Record<string, number> = { p: 0, n: 0, b: 0, r: 0, q: 0 };

  for (const ch of boardPart) {
    const lower = ch.toLowerCase();
    if (!(lower in START_COUNTS)) continue;
    if (ch === lower) blackCounts[lower] += 1;
    else whiteCounts[lower] += 1;
  }

  const order = ['q', 'r', 'b', 'n', 'p'];
  const byWhite: string[] = [];
  const byBlack: string[] = [];
  let whiteMat = 0;
  let blackMat = 0;

  for (const piece of order) {
    whiteMat += whiteCounts[piece] * PIECE_VALUES[piece];
    blackMat += blackCounts[piece] * PIECE_VALUES[piece];

    const missingBlack = Math.max(0, START_COUNTS[piece] - blackCounts[piece]);
    for (let i = 0; i < missingBlack; i++) byWhite.push(piece);

    const missingWhite = Math.max(0, START_COUNTS[piece] - whiteCounts[piece]);
    for (let i = 0; i < missingWhite; i++) byBlack.push(piece);
  }

  return {
    byWhite,
    byBlack,
    advantage: whiteMat - blackMat,
  };
}

export function calculateEloDelta(
  playerRating: number,
  opponentRating: number,
  score: 0 | 0.5 | 1,
  gamesPlayed = 20,
): number {
  const k = gamesPlayed < 15 ? 40 : playerRating >= 2000 ? 16 : 24;
  const expected = 1 / (1 + Math.pow(10, (opponentRating - playerRating) / 400));
  return Math.round(k * (score - expected));
}

export function classifyCpLoss(cpLoss: number): MoveAnalysis['classification'] {
  if (cpLoss <= 20) return 'best';
  if (cpLoss <= 65) return 'good';
  if (cpLoss <= 140) return 'inaccuracy';
  if (cpLoss <= 280) return 'mistake';
  return 'blunder';
}

export function detectDrawReason(chess: Chess): GameResultReason | null {
  if (chess.isStalemate()) return 'stalemate';
  if (chess.isInsufficientMaterial()) return 'insufficient_material';
  if (chess.isThreefoldRepetition()) return 'repetition';
  if (chess.isDrawByFiftyMoves()) return 'fifty_move';
  if (chess.isDraw()) return 'fifty_move';
  return null;
}

export function detectGameOver(chess: Chess): { winner: PieceColor | 'draw'; reason: GameResultReason } | null {
  if (chess.isCheckmate()) {
    const winner: PieceColor = chess.turn() === 'w' ? 'b' : 'w';
    return { winner, reason: 'checkmate' };
  }
  const drawReason = detectDrawReason(chess);
  if (drawReason) {
    return { winner: 'draw', reason: drawReason };
  }
  return null;
}

export function formatClock(ms: number): string {
  const clamped = Math.max(0, Math.floor(ms));
  const totalSec = Math.ceil(clamped / 1000);
  if (clamped < 10_000 && clamped > 0) {
    const sec = Math.floor(clamped / 1000);
    const tenths = Math.floor((clamped % 1000) / 100);
    return `0:0${sec}.${tenths}`;
  }
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

export function uciToMove(uci: string): { from: string; to: string; promotion?: 'q' | 'r' | 'b' | 'n' } {
  const clean = uci.trim().toLowerCase();
  const from = clean.slice(0, 2);
  const to = clean.slice(2, 4);
  const promo = clean.length >= 5 ? (clean[4] as 'q' | 'r' | 'b' | 'n') : undefined;
  return promo && ['q', 'r', 'b', 'n'].includes(promo) ? { from, to, promotion: promo } : { from, to };
}

export function getKingSquare(chess: Chess, color: PieceColor): string | null {
  const board = chess.board();
  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const piece = board[r][c];
      if (piece && piece.type === 'k' && piece.color === color) {
        return piece.square;
      }
    }
  }
  return null;
}

export function uciToSan(fen: string, uci: string | null): string | null {
  if (!uci) return null;
  try {
    const c = new Chess(fen);
    const mv = c.move(uciToMove(uci));
    return mv ? mv.san : null;
  } catch {
    return null;
  }
}

export function getTodayUtcDate(now = new Date()): string {
  return now.toISOString().slice(0, 10);
}

export function getYesterdayUtcDate(dateStr: string): string {
  const d = new Date(`${dateStr}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - 1);
  return d.toISOString().slice(0, 10);
}
