import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Chess } from 'chess.js';
import {
  ChevronLeft,
  ChevronRight,
  Flag,
  Handshake,
  Lightbulb,
  RefreshCw,
  Search,
  Undo2,
  X,
} from 'lucide-react';
import {
  BOT_LEVELS,
  STARTING_FEN,
  TIME_CONTROL_MAP,
  detectGameOver,
  getCapturedSummary,
  uciToMove,
  type BoardThemeId,
  type BotDifficulty,
  type GameResultReason,
  type Language,
  type MoveAnalysis,
  type MoveRecord,
  type OnlineGameState,
  type PieceColor,
  type PieceSetId,
  type PromotionPiece,
  type TimeControl,
  type UserProfile,
} from '@shatranj/shared';
import { BoardView } from '../components/BoardView';
import { ClockBar } from '../components/ClockBar';
import { MoveList } from '../components/MoveList';
import { GameOverModal } from '../components/GameOverModal';
import { getSharedStockfish } from '../engine/stockfishWorker';
import { analyzeGameMoves, type ReviewSummary } from '../engine/review';
import { sound } from '../audio/sound';
import { haptics, shareTelegramText } from '../telegram/tg';
import { t } from '../i18n/strings';

export interface LocalGameConfig {
  difficulty: BotDifficulty;
  playerColor: PieceColor;
  timeControlId: TimeControl['id'];
}

interface GameScreenProps {
  mode: 'computer' | 'online' | 'review-only';
  user: UserProfile;
  lang: Language;
  boardTheme: BoardThemeId;
  pieceSet: PieceSetId;
  localConfig?: LocalGameConfig | null;
  onlineGame?: OnlineGameState | null;
  reviewMovesSeed?: MoveRecord[] | null;
  onOnlineMove?: (gameId: string, from: string, to: string, promo?: PromotionPiece) => void;
  onOnlineResign?: (gameId: string) => void;
  onOnlineDrawOffer?: (gameId: string) => void;
  onOnlineDrawRespond?: (gameId: string, accept: boolean) => void;
  onOnlineRematch?: (gameId: string) => void;
  onExit: () => void;
}

export function GameScreen({
  mode,
  user,
  lang,
  boardTheme,
  pieceSet,
  localConfig,
  onlineGame,
  reviewMovesSeed,
  onOnlineMove,
  onOnlineResign,
  onOnlineDrawOffer,
  onOnlineDrawRespond,
  onOnlineRematch,
  onExit,
}: GameScreenProps) {
  const isOnline = mode === 'online' && Boolean(onlineGame);
  const isReviewOnly = mode === 'review-only';
  const tc = isOnline
    ? onlineGame!.timeControl
    : TIME_CONTROL_MAP[localConfig?.timeControlId ?? '5+0'];

  // Local AI state
  const chessRef = useRef<Chess>(new Chess());
  const [localFen, setLocalFen] = useState(STARTING_FEN);
  const [localMoves, setLocalMoves] = useState<MoveRecord[]>([]);
  const [localWhiteMs, setLocalWhiteMs] = useState(tc.initialMs);
  const [localBlackMs, setLocalBlackMs] = useState(tc.initialMs);
  const [localWinner, setLocalWinner] = useState<PieceColor | 'draw' | null>(null);
  const [localReason, setLocalReason] = useState<GameResultReason | null>(null);
  const [aiThinking, setAiThinking] = useState(false);

  // Common UI state
  const [orientation, setOrientation] = useState<PieceColor>(
    isOnline
      ? onlineGame!.black?.id === user.id
        ? 'b'
        : 'w'
      : localConfig?.playerColor ?? 'w',
  );
  const [hintMove, setHintMove] = useState<{ from: string; to: string } | null>(null);
  const [viewPly, setViewPly] = useState<number | null>(null);
  const [showGameOver, setShowGameOver] = useState(false);

  // Post-game review state
  const [reviewMode, setReviewMode] = useState(isReviewOnly);
  const [reviewLoading, setReviewLoading] = useState(false);
  const [reviewProgress, setReviewProgress] = useState({ cur: 0, total: 0 });
  const [reviewSummary, setReviewSummary] = useState<ReviewSummary | null>(null);

  // Live synced clock tick for display (using local receivedAt to avoid server/client clock skew)
  const [nowTick, setNowTick] = useState(Date.now());
  const lastSoundPlyRef = useRef(0);
  const receivedAtRef = useRef(Date.now());

  useEffect(() => {
    if (isOnline && onlineGame) {
      receivedAtRef.current = Date.now();
    }
  }, [isOnline, onlineGame?.serverNow, onlineGame?.moves.length, onlineGame?.status]);

  const playerColor: PieceColor = isOnline
    ? onlineGame!.black?.id === user.id
      ? 'b'
      : 'w'
    : localConfig?.playerColor ?? 'w';

  const moves: MoveRecord[] = isReviewOnly
    ? reviewMovesSeed ?? []
    : isOnline
      ? onlineGame!.moves
      : localMoves;

  const liveFen = isReviewOnly
    ? moves[moves.length - 1]?.fen ?? STARTING_FEN
    : isOnline
      ? onlineGame!.fen
      : localFen;

  const winner = isOnline ? onlineGame!.winner : localWinner;
  const reason = isOnline ? onlineGame!.resultReason : localReason;
  const isFinished = isReviewOnly || (isOnline ? onlineGame!.status === 'finished' : Boolean(localWinner));

  // Sync orientation & reset transient state on new online game (e.g. rematch)
  useEffect(() => {
    if (isOnline && onlineGame) {
      setOrientation(onlineGame.black?.id === user.id ? 'b' : 'w');
      lastSoundPlyRef.current = 0;
      setShowGameOver(false);
      setReviewMode(false);
      setReviewSummary(null);
      setViewPly(null);
      setHintMove(null);
    }
  }, [isOnline, onlineGame?.id, user.id]);

  // Reset local AI game if config changes
  useEffect(() => {
    if (mode !== 'computer') return;
    chessRef.current = new Chess();
    setLocalFen(STARTING_FEN);
    setLocalMoves([]);
    setLocalWhiteMs(tc.initialMs);
    setLocalBlackMs(tc.initialMs);
    setLocalWinner(null);
    setLocalReason(null);
    setHintMove(null);
    setViewPly(null);
    setReviewMode(false);
    setReviewSummary(null);
    setShowGameOver(false);
    setOrientation(localConfig?.playerColor ?? 'w');
    lastSoundPlyRef.current = 0;
  }, [mode, localConfig?.difficulty, localConfig?.playerColor, localConfig?.timeControlId, tc.initialMs]);

  // Play sound & haptics on new online moves
  useEffect(() => {
    if (!isOnline || !onlineGame) return;
    const latest = onlineGame.moves[onlineGame.moves.length - 1];
    if (latest && latest.ply > lastSoundPlyRef.current) {
      lastSoundPlyRef.current = latest.ply;
      setHintMove(null);
      setViewPly(null);
      if (onlineGame.inCheck) {
        sound.check();
        haptics.check();
      } else if (latest.captured) {
        sound.capture();
        haptics.capture();
      } else if (latest.san.startsWith('O-O')) {
        sound.castle();
        haptics.move();
      } else {
        sound.move();
        haptics.move();
      }
    }
    if (onlineGame.status === 'finished' && onlineGame.winner) {
      const won = onlineGame.winner === playerColor;
      if (won) {
        sound.win();
        haptics.win();
      } else if (onlineGame.winner !== 'draw') {
        sound.lose();
        haptics.lose();
      }
      if (!reviewMode) setShowGameOver(true);
    }
  }, [isOnline, onlineGame?.moves.length, onlineGame?.status, onlineGame?.inCheck, onlineGame?.winner, playerColor, reviewMode]);

  // Tick clocks smoothly
  useEffect(() => {
    if (isFinished || isReviewOnly) return;
    const id = setInterval(() => {
      const now = Date.now();
      setNowTick(now);
      if (mode === 'computer' && localMoves.length >= 1) {
        const turn = chessRef.current.turn();
        if (turn === 'w') {
          setLocalWhiteMs((prev) => {
            const next = Math.max(0, prev - 200);
            if (next === 0 && !localWinner) {
              setLocalWinner('b');
              setLocalReason('timeout');
              setShowGameOver(true);
              sound.lose();
              haptics.lose();
            }
            return next;
          });
        } else {
          setLocalBlackMs((prev) => {
            const next = Math.max(0, prev - 200);
            if (next === 0 && !localWinner) {
              setLocalWinner('w');
              setLocalReason('timeout');
              setShowGameOver(true);
              sound.win();
              haptics.win();
            }
            return next;
          });
        }
      }
    }, 200);
    return () => clearInterval(id);
  }, [isFinished, isReviewOnly, mode, localMoves.length, localWinner]);

  // Compute displayed clocks
  const displayClocks = useMemo(() => {
    if (!isOnline || !onlineGame) {
      return { whiteMs: localWhiteMs, blackMs: localBlackMs };
    }
    if (onlineGame.status !== 'active' || onlineGame.moves.length < 1) {
      return { whiteMs: onlineGame.whiteMs, blackMs: onlineGame.blackMs };
    }
    const elapsed = Math.max(0, nowTick - receivedAtRef.current);
    return {
      whiteMs: onlineGame.turn === 'w' ? Math.max(0, onlineGame.whiteMs - elapsed) : onlineGame.whiteMs,
      blackMs: onlineGame.turn === 'b' ? Math.max(0, onlineGame.blackMs - elapsed) : onlineGame.blackMs,
    };
  }, [isOnline, onlineGame, localWhiteMs, localBlackMs, nowTick]);

  // Apply local move helper
  const applyLocalMove = useCallback(
    (from: string, to: string, promotion?: PromotionPiece): boolean => {
      const chess = chessRef.current;
      let move;
      try {
        move = chess.move({ from, to, promotion });
      } catch {
        sound.illegal();
        return false;
      }
      if (!move) {
        sound.illegal();
        return false;
      }

      if (move.color === 'w') setLocalWhiteMs((ms) => ms + tc.incrementMs);
      else setLocalBlackMs((ms) => ms + tc.incrementMs);

      const rec: MoveRecord = {
        ply: chess.history().length,
        san: move.san,
        uci: `${move.from}${move.to}${move.promotion ?? ''}`,
        from: move.from,
        to: move.to,
        fen: chess.fen(),
        color: move.color as PieceColor,
        captured: move.captured,
        promotion: move.promotion as PromotionPiece | undefined,
        playedAt: Date.now(),
      };

      setLocalFen(chess.fen());
      setLocalMoves((prev) => [...prev, rec]);
      setHintMove(null);
      setViewPly(null);

      if (chess.inCheck()) {
        sound.check();
        haptics.check();
      } else if (move.captured) {
        sound.capture();
        haptics.capture();
      } else if (move.san.startsWith('O-O')) {
        sound.castle();
        haptics.move();
      } else {
        sound.move();
        haptics.move();
      }

      const over = detectGameOver(chess);
      if (over) {
        setLocalWinner(over.winner);
        setLocalReason(over.reason);
        setShowGameOver(true);
        if (over.winner === playerColor) {
          sound.win();
          haptics.win();
        } else if (over.winner !== 'draw') {
          sound.lose();
          haptics.lose();
        }
      }
      return true;
    },
    [tc.incrementMs, playerColor],
  );

  // Trigger Stockfish move when it's computer's turn
  useEffect(() => {
    if (mode !== 'computer' || isFinished || reviewMode) return;
    const turn = chessRef.current.turn();
    if (turn === playerColor) return;

    let cancelled = false;
    setAiThinking(true);
    const fen = chessRef.current.fen();

    const timer = setTimeout(async () => {
      const bestUci = await getSharedStockfish().getBestMove(fen, localConfig?.difficulty ?? 'medium');
      if (cancelled || !bestUci) {
        setAiThinking(false);
        return;
      }
      const parsed = uciToMove(bestUci);
      applyLocalMove(parsed.from, parsed.to, parsed.promotion);
      setAiThinking(false);
    }, 260);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [mode, localFen, isFinished, reviewMode, playerColor, localConfig?.difficulty, applyLocalMove]);

  // Auto-start review when opened in review-only mode
  useEffect(() => {
    if (isReviewOnly && moves.length > 0 && !reviewSummary && !reviewLoading) {
      void startReview();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isReviewOnly]);

  async function startReview() {
    if (moves.length === 0) return;
    setShowGameOver(false);
    setReviewMode(true);
    setViewPly(1);
    setReviewLoading(true);
    setReviewProgress({ cur: 0, total: moves.length });
    const summary = await analyzeGameMoves(moves, (cur, total) => setReviewProgress({ cur, total }));
    setReviewSummary(summary);
    setReviewLoading(false);
  }

  function handleBoardMove(from: string, to: string, promo?: PromotionPiece): boolean {
    if (isFinished || reviewMode || viewPly !== null) return false;
    if (isOnline && onlineGame) {
      if (onlineGame.turn !== playerColor) return false;
      onOnlineMove?.(onlineGame.id, from, to, promo);
      return true;
    }
    if (aiThinking || chessRef.current.turn() !== playerColor) return false;
    return applyLocalMove(from, to, promo);
  }

  function handleUndo() {
    if (mode !== 'computer' || aiThinking || localMoves.length === 0 || isFinished) return;
    // Undo back to player's turn (usually 2 plies)
    const chess = chessRef.current;
    chess.undo();
    if (chess.turn() !== playerColor && chess.history().length > 0) {
      chess.undo();
    }
    setLocalFen(chess.fen());
    setLocalMoves((prev) => prev.slice(0, chess.history().length));
    setHintMove(null);
    setViewPly(null);
    sound.click();
  }

  async function handleHint() {
    if (mode !== 'computer' || isFinished || aiThinking) return;
    const evalRes = await getSharedStockfish().evaluatePosition(chessRef.current.fen(), 10, 500);
    if (evalRes.bestMoveUci) {
      const m = uciToMove(evalRes.bestMoveUci);
      setHintMove({ from: m.from, to: m.to });
      haptics.select();
    }
  }

  function handleShareResult() {
    const won = winner !== 'draw' && winner === playerColor;
    const resultWord = winner === 'draw' ? 'drew' : won ? 'won' : 'played';
    const text = `👑 Shatranj Arena — I ${resultWord} a ${tc.label} chess match in ${moves.length} plies! Think you can beat me?`;
    shareTelegramText(text);
  }

  // Displayed position (supports stepping through move history & review)
  const activePly = viewPly ?? moves.length;
  const displayedFen = activePly === 0 ? STARTING_FEN : (moves[activePly - 1]?.fen ?? liveFen);
  const displayedLastMove = activePly > 0 && moves[activePly - 1]
    ? { from: moves[activePly - 1].from, to: moves[activePly - 1].to }
    : null;

  const activeAnalysis: MoveAnalysis | null =
    reviewMode && reviewSummary && activePly > 0 ? (reviewSummary.analyses[activePly - 1] ?? null) : null;

  const reviewHintArrow = activeAnalysis && activeAnalysis.bestMoveUci && activeAnalysis.classification !== 'best'
    ? { from: activeAnalysis.bestMoveUci.slice(0, 2), to: activeAnalysis.bestMoveUci.slice(2, 4) }
    : null;

  const captured = useMemo(() => getCapturedSummary(displayedFen), [displayedFen]);
  const liveTurn = isOnline ? onlineGame!.turn : chessRef.current.turn();

  const botCfg = BOT_LEVELS.find((l) => l.id === localConfig?.difficulty) ?? BOT_LEVELS[1];
  const whiteInfo = isOnline
    ? {
        name: onlineGame!.white?.displayName ?? 'Waiting...',
        rating: onlineGame!.white?.rating,
        photoUrl: onlineGame!.white?.photoUrl,
        connected: onlineGame!.connected.white,
        isBot: false,
      }
    : {
        name: playerColor === 'w' ? user.firstName : `Stockfish (${botCfg.id})`,
        rating: playerColor === 'w' ? user.rating : botCfg.eloEstimate,
        photoUrl: playerColor === 'w' ? user.photoUrl : null,
        connected: true,
        isBot: playerColor !== 'w',
      };

  const blackInfo = isOnline
    ? {
        name: onlineGame!.black?.displayName ?? 'Waiting...',
        rating: onlineGame!.black?.rating,
        photoUrl: onlineGame!.black?.photoUrl,
        connected: onlineGame!.connected.black,
        isBot: false,
      }
    : {
        name: playerColor === 'b' ? user.firstName : `Stockfish (${botCfg.id})`,
        rating: playerColor === 'b' ? user.rating : botCfg.eloEstimate,
        photoUrl: playerColor === 'b' ? user.photoUrl : null,
        connected: true,
        isBot: playerColor !== 'b',
      };

  const topColor: PieceColor = orientation === 'w' ? 'b' : 'w';
  const bottomColor: PieceColor = orientation;
  const topPlayer = topColor === 'w' ? whiteInfo : blackInfo;
  const bottomPlayer = bottomColor === 'w' ? whiteInfo : blackInfo;

  return (
    <main className="game-screen">
      {/* Top Opponent Bar */}
      <ClockBar
        name={topPlayer.name}
        rating={topPlayer.rating}
        photoUrl={topPlayer.photoUrl}
        capturedPieces={topColor === 'w' ? captured.byWhite : captured.byBlack}
        materialAdvantage={topColor === 'w' ? Math.max(0, captured.advantage) : Math.max(0, -captured.advantage)}
        timeMs={topColor === 'w' ? displayClocks.whiteMs : displayClocks.blackMs}
        isTurn={!isFinished && liveTurn === topColor}
        isConnected={topPlayer.connected}
        showClock={!isReviewOnly}
        isBot={topPlayer.isBot}
      />

      {/* Contextual banners: thinking / draw offer / review insight */}
      {aiThinking && !reviewMode && (
        <div className="status-banner">
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 7 }}>
            <span className="spinner" />
            {t(lang, 'thinking')}
          </span>
        </div>
      )}

      {isOnline && onlineGame?.drawOfferBy && onlineGame.drawOfferBy !== playerColor && !isFinished && (
        <div className="status-banner">
          <span>{t(lang, 'drawOfferedByOpp')}</span>
          <div style={{ display: 'flex', gap: 6 }}>
            <button type="button" className="btn btn-gold btn-sm" onClick={() => onOnlineDrawRespond?.(onlineGame.id, true)}>
              {t(lang, 'accept')}
            </button>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => onOnlineDrawRespond?.(onlineGame.id, false)}>
              {t(lang, 'decline')}
            </button>
          </div>
        </div>
      )}

      {reviewMode && (
        <div className="status-banner" style={{ flexDirection: 'column', alignItems: 'stretch', gap: 6 }}>
          {reviewLoading ? (
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <span className="spinner" />
              <span>
                {t(lang, 'analyzing')} ({reviewProgress.cur}/{reviewProgress.total})
              </span>
            </div>
          ) : (
            <>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <strong style={{ fontSize: 12 }}>
                  {activeAnalysis
                    ? `${activeAnalysis.san} — ${activeAnalysis.classification.toUpperCase()}${activeAnalysis.bestMoveSan && activeAnalysis.classification !== 'best' ? ` · ${t(lang, 'reviewBetter')} ${activeAnalysis.bestMoveSan}` : ''}`
                    : t(lang, 'review')}
                </strong>
                <button
                  type="button"
                  className="icon-btn"
                  style={{ width: 26, height: 26 }}
                  onClick={() => (isReviewOnly ? onExit() : setReviewMode(false))}
                  aria-label="Close review"
                >
                  <X size={14} />
                </button>
              </div>
              {reviewSummary && (
                <div className="eval-summary-grid">
                  <div className="eval-pill">
                    <strong style={{ color: '#5ee3a3' }}>{reviewSummary.counts[playerColor].best}</strong>
                    {t(lang, 'reviewBest')}
                  </div>
                  <div className="eval-pill">
                    <strong style={{ color: '#f3d26b' }}>{reviewSummary.counts[playerColor].inaccuracy}</strong>
                    {t(lang, 'reviewInaccuracy')}
                  </div>
                  <div className="eval-pill">
                    <strong style={{ color: '#ffaa5b' }}>{reviewSummary.counts[playerColor].mistake}</strong>
                    {t(lang, 'reviewMistake')}
                  </div>
                  <div className="eval-pill">
                    <strong style={{ color: '#ff6b73' }}>{reviewSummary.counts[playerColor].blunder}</strong>
                    {t(lang, 'reviewBlunder')}
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      )}

      {/* Chess Board */}
      <BoardView
        fen={displayedFen}
        orientation={orientation}
        boardTheme={boardTheme}
        pieceSet={pieceSet}
        lang={lang}
        interactive={!isFinished && !reviewMode && viewPly === null && (!isOnline || onlineGame!.status === 'active')}
        allowedColor={playerColor}
        lastMove={displayedLastMove}
        hintMove={reviewMode ? reviewHintArrow : hintMove}
        onMove={handleBoardMove}
      />

      {/* Bottom Player Bar */}
      <ClockBar
        name={bottomPlayer.name}
        rating={bottomPlayer.rating}
        photoUrl={bottomPlayer.photoUrl}
        capturedPieces={bottomColor === 'w' ? captured.byWhite : captured.byBlack}
        materialAdvantage={bottomColor === 'w' ? Math.max(0, captured.advantage) : Math.max(0, -captured.advantage)}
        timeMs={bottomColor === 'w' ? displayClocks.whiteMs : displayClocks.blackMs}
        isTurn={!isFinished && liveTurn === bottomColor}
        isConnected={bottomPlayer.connected}
        showClock={!isReviewOnly}
        isBot={bottomPlayer.isBot}
      />

      {/* Move History Strip */}
      <MoveList
        moves={moves}
        currentPly={activePly}
        analyses={reviewSummary?.analyses}
        onSelectPly={(ply) => setViewPly(ply === moves.length && !reviewMode ? null : ply)}
      />

      {/* Bottom Controls */}
      <div className="action-bar">
        <button
          type="button"
          className="btn btn-ghost"
          onClick={() => setViewPly(Math.max(0, activePly - 1))}
          disabled={activePly === 0}
          aria-label="Previous move"
        >
          <ChevronLeft size={16} />
        </button>
        <button
          type="button"
          className="btn btn-ghost"
          onClick={() => setViewPly(activePly + 1 >= moves.length ? (reviewMode ? moves.length : null) : activePly + 1)}
          disabled={activePly >= moves.length}
          aria-label="Next move"
        >
          <ChevronRight size={16} />
        </button>

        {mode === 'computer' && !isFinished && (
          <>
            <button type="button" className="btn btn-ghost" onClick={handleUndo} disabled={aiThinking || moves.length === 0}>
              <Undo2 size={14} />
              <span>{t(lang, 'undo')}</span>
            </button>
            <button type="button" className="btn btn-ghost" onClick={handleHint} disabled={aiThinking}>
              <Lightbulb size={14} />
              <span>{t(lang, 'hint')}</span>
            </button>
          </>
        )}

        {isOnline && !isFinished && (
          <button
            type="button"
            className="btn btn-ghost"
            onClick={() => onlineGame && onOnlineDrawOffer?.(onlineGame.id)}
            disabled={onlineGame?.drawOfferBy === playerColor}
          >
            <Handshake size={14} />
            <span>{t(lang, 'draw')}</span>
          </button>
        )}

        <button
          type="button"
          className="btn btn-ghost"
          onClick={() => setOrientation((o) => (o === 'w' ? 'b' : 'w'))}
          aria-label={t(lang, 'flip')}
        >
          <RefreshCw size={14} />
        </button>

        {!isFinished ? (
          <button
            type="button"
            className="btn btn-danger"
            onClick={() => {
              if (isOnline && onlineGame) {
                onOnlineResign?.(onlineGame.id);
              } else {
                setLocalWinner(playerColor === 'w' ? 'b' : 'w');
                setLocalReason('resign');
                setShowGameOver(true);
                sound.lose();
                haptics.lose();
              }
            }}
          >
            <Flag size={14} />
            <span>{t(lang, 'resign')}</span>
          </button>
        ) : (
          <button type="button" className="btn btn-gold" onClick={() => void startReview()}>
            <Search size={14} />
            <span>{t(lang, 'review')}</span>
          </button>
        )}
      </div>

      <GameOverModal
        open={showGameOver && isFinished && !isReviewOnly}
        winner={winner}
        playerColor={playerColor}
        reason={reason}
        ratingDelta={isOnline && onlineGame?.ratingDelta ? (playerColor === 'w' ? onlineGame.ratingDelta.white : onlineGame.ratingDelta.black) : null}
        canRematch={isOnline || mode === 'computer'}
        rematchPending={Boolean(isOnline && onlineGame?.rematchVotes.includes(playerColor))}
        lang={lang}
        onRematch={() => {
          if (isOnline && onlineGame) {
            onOnlineRematch?.(onlineGame.id);
          } else {
            chessRef.current = new Chess();
            setLocalFen(STARTING_FEN);
            setLocalMoves([]);
            setLocalWhiteMs(tc.initialMs);
            setLocalBlackMs(tc.initialMs);
            setLocalWinner(null);
            setLocalReason(null);
            setReviewMode(false);
            setReviewSummary(null);
            setHintMove(null);
            setShowGameOver(false);
          }
        }}
        onReview={() => void startReview()}
        onShare={handleShareResult}
        onHome={onExit}
        onClose={() => setShowGameOver(false)}
      />
    </main>
  );
}
