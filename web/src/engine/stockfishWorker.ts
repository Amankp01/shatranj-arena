import { Chess } from 'chess.js';
import { BOT_LEVELS, type BotDifficulty } from '@shatranj/shared';

export interface EngineEvalResult {
  bestMoveUci: string | null;
  scoreCp: number; // From side-to-move perspective (mate mapped to ±30000)
  depth: number;
}

/**
 * Wrapper around single-threaded Stockfish 19 Lite WASM running inside a Web Worker.
 * Works cleanly inside Telegram WebView without COOP/COEP SharedArrayBuffer headers.
 */
export class StockfishClient {
  private worker: Worker | null = null;
  private ready = false;
  private initFailed = false;
  private listeners = new Set<(line: string) => void>();
  private initPromise: Promise<void> | null = null;
  private queue: Promise<unknown> = Promise.resolve();

  async init(): Promise<void> {
    if (this.ready || this.initFailed) return;
    if (this.initPromise) return this.initPromise;

    this.initPromise = new Promise<void>((resolve) => {
      try {
        const worker = new Worker('/stockfish/stockfish.js');
        this.worker = worker;

        const timeout = setTimeout(() => {
          if (!this.ready) {
            console.warn('[stockfish] Init timeout — using JS fallback evaluator');
            this.initFailed = true;
            resolve();
          }
        }, 12_000);

        worker.onmessage = (e: MessageEvent) => {
          const line = typeof e.data === 'string' ? e.data : String(e.data ?? '');
          if (line.includes('uciok')) {
            worker.postMessage('isready');
          } else if (line.includes('readyok')) {
            this.ready = true;
            clearTimeout(timeout);
            resolve();
          }
          for (const cb of this.listeners) cb(line);
        };

        worker.onerror = (err) => {
          console.warn('[stockfish] Worker error — using JS fallback evaluator:', err.message);
          this.initFailed = true;
          clearTimeout(timeout);
          resolve();
        };

        worker.postMessage('uci');
      } catch (err) {
        console.warn('[stockfish] Could not spawn worker:', err);
        this.initFailed = true;
        resolve();
      }
    });

    return this.initPromise;
  }

  private enqueue<T>(fn: () => Promise<T>): Promise<T> {
    const run = this.queue.then(fn, fn);
    this.queue = run.then(
      () => undefined,
      () => undefined,
    );
    return run;
  }

  private send(cmd: string) {
    this.worker?.postMessage(cmd);
  }

  async getBestMove(fen: string, difficulty: BotDifficulty): Promise<string | null> {
    const cfg = BOT_LEVELS.find((l) => l.id === difficulty) ?? BOT_LEVELS[1];

    // Add gentle human-like randomness on Easy/Medium so beginners can genuinely win
    if (cfg.randomness > 0 && Math.random() < cfg.randomness) {
      const chess = new Chess(fen);
      const moves = chess.moves({ verbose: true });
      if (moves.length > 0) {
        // Pick among top half of moves or random legal move
        const m = moves[Math.floor(Math.random() * moves.length)];
        return `${m.from}${m.to}${m.promotion ?? ''}`;
      }
    }

    await this.init();
    if (!this.ready || !this.worker) {
      return fallbackPickMove(fen, difficulty);
    }

    return this.enqueue(
      () =>
        new Promise<string | null>((resolve) => {
          let settled = false;
          const finish = (mv: string | null) => {
            if (settled) return;
            settled = true;
            this.listeners.delete(onLine);
            clearTimeout(timer);
            resolve(mv);
          };

          const timer = setTimeout(() => {
            this.send('stop');
            finish(fallbackPickMove(fen, difficulty));
          }, cfg.moveTimeMs + 3500);

          const onLine = (line: string) => {
            if (line.startsWith('bestmove')) {
              const parts = line.trim().split(/\s+/);
              const move = parts[1];
              finish(!move || move === '(none)' ? null : move);
            }
          };

          this.listeners.add(onLine);
          this.send(`setoption name Skill Level value ${cfg.skillLevel}`);
          this.send(`position fen ${fen}`);
          this.send(`go depth ${cfg.depth} movetime ${cfg.moveTimeMs}`);
        }),
    );
  }

  async evaluatePosition(fen: string, depth = 9, moveTimeMs = 450): Promise<EngineEvalResult> {
    const chess = new Chess(fen);
    if (chess.isCheckmate()) {
      return { bestMoveUci: null, scoreCp: -30000, depth: 0 };
    }
    if (chess.isDraw()) {
      return { bestMoveUci: null, scoreCp: 0, depth: 0 };
    }

    await this.init();
    if (!this.ready || !this.worker) {
      return fallbackEvaluate(fen);
    }

    return this.enqueue(
      () =>
        new Promise<EngineEvalResult>((resolve) => {
          let lastCp = 0;
          let lastDepth = 0;
          let settled = false;

          const finish = (bestMoveUci: string | null) => {
            if (settled) return;
            settled = true;
            this.listeners.delete(onLine);
            clearTimeout(timer);
            resolve({ bestMoveUci, scoreCp: lastCp, depth: lastDepth });
          };

          const timer = setTimeout(() => {
            this.send('stop');
            finish(fallbackPickMove(fen, 'medium'));
          }, moveTimeMs + 2500);

          const onLine = (line: string) => {
            if (line.startsWith('info ')) {
              const dMatch = /\bdepth\s+(\d+)/.exec(line);
              if (dMatch) lastDepth = Number(dMatch[1]);
              const cpMatch = /\bscore cp\s+(-?\d+)/.exec(line);
              if (cpMatch) {
                lastCp = Number(cpMatch[1]);
              } else {
                const mateMatch = /\bscore mate\s+(-?\d+)/.exec(line);
                if (mateMatch) {
                  const m = Number(mateMatch[1]);
                  lastCp = m > 0 ? 30000 - m * 100 : -30000 - m * 100;
                }
              }
            } else if (line.startsWith('bestmove')) {
              const parts = line.trim().split(/\s+/);
              const move = parts[1];
              finish(!move || move === '(none)' ? null : move);
            }
          };

          this.listeners.add(onLine);
          this.send('setoption name Skill Level value 20');
          this.send(`position fen ${fen}`);
          this.send(`go depth ${depth} movetime ${moveTimeMs}`);
        }),
    );
  }

  terminate() {
    this.listeners.clear();
    this.worker?.terminate();
    this.worker = null;
    this.ready = false;
  }
}

// ---------------------------------------------------------------------------
// Lightweight pure-JS material + capture + center-control fallback evaluator
// ---------------------------------------------------------------------------

const MAT: Record<string, number> = { p: 100, n: 320, b: 330, r: 500, q: 900, k: 0 };

function scoreMaterial(chess: Chess): number {
  if (chess.isCheckmate()) return chess.turn() === 'w' ? -30000 : 30000;
  if (chess.isDraw()) return 0;
  let score = 0;
  const board = chess.board();
  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const p = board[r][c];
      if (!p) continue;
      const centerBonus = (3.5 - Math.abs(3.5 - r)) * 4 + (3.5 - Math.abs(3.5 - c)) * 4;
      const val = MAT[p.type] + (p.type === 'p' || p.type === 'n' ? centerBonus : 0);
      score += p.color === 'w' ? val : -val;
    }
  }
  return chess.turn() === 'w' ? score : -score;
}

function fallbackEvaluate(fen: string): EngineEvalResult {
  const chess = new Chess(fen);
  const moves = chess.moves({ verbose: true });
  let bestScore = -Infinity;
  let bestUci: string | null = null;
  for (const m of moves) {
    chess.move(m);
    const s = -scoreMaterial(chess);
    chess.undo();
    if (s > bestScore) {
      bestScore = s;
      bestUci = `${m.from}${m.to}${m.promotion ?? ''}`;
    }
  }
  return { bestMoveUci: bestUci, scoreCp: bestScore === -Infinity ? 0 : Math.round(bestScore), depth: 1 };
}

function fallbackPickMove(fen: string, difficulty: BotDifficulty): string | null {
  const chess = new Chess(fen);
  const moves = chess.moves({ verbose: true });
  if (!moves.length) return null;
  if (difficulty === 'easy') {
    const m = moves[Math.floor(Math.random() * moves.length)];
    return `${m.from}${m.to}${m.promotion ?? ''}`;
  }
  return fallbackEvaluate(fen).bestMoveUci;
}

let sharedEngine: StockfishClient | null = null;
export function getSharedStockfish(): StockfishClient {
  if (!sharedEngine) {
    sharedEngine = new StockfishClient();
  }
  return sharedEngine;
}
