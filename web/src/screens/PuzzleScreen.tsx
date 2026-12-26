import { useEffect, useRef, useState } from 'react';
import { Chess } from 'chess.js';
import { Flame, Lightbulb, RotateCcw, Share2, Trophy } from 'lucide-react';
import {
  getPuzzleForDate,
  getTodayUtcDate,
  uciToMove,
  type BoardThemeId,
  type DailyPuzzle,
  type Language,
  type PieceSetId,
  type PromotionPiece,
} from '@shatranj/shared';
import { api } from '../api/client';
import { BoardView } from '../components/BoardView';
import { t } from '../i18n/strings';
import { sound } from '../audio/sound';
import { haptics, shareTelegramText } from '../telegram/tg';

interface PuzzleScreenProps {
  lang: Language;
  boardTheme: BoardThemeId;
  pieceSet: PieceSetId;
  onStreakUpdate: (streak: number, best: number) => void;
}

export function PuzzleScreen({ lang, boardTheme, pieceSet, onStreakUpdate }: PuzzleScreenProps) {
  const [puzzle, setPuzzle] = useState<DailyPuzzle>(() => getPuzzleForDate(getTodayUtcDate()));
  const [fen, setFen] = useState(puzzle.fen);
  const [stepIdx, setStepIdx] = useState(0);
  const [submittedMoves, setSubmittedMoves] = useState<string[]>([]);
  const [solved, setSolved] = useState(false);
  const [streak, setStreak] = useState(0);
  const [bestStreak, setBestStreak] = useState(0);
  const [showHint, setShowHint] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [lastMove, setLastMove] = useState<{ from: string; to: string } | null>(null);
  const [waitingReply, setWaitingReply] = useState(false);
  const replyTimerRef = useRef<number | null>(null);

  useEffect(() => () => {
    if (replyTimerRef.current) window.clearTimeout(replyTimerRef.current);
  }, []);

  useEffect(() => {
    api.getDailyPuzzle()
      .then((res) => {
        setPuzzle(res.puzzle);
        setFen(res.puzzle.fen);
        setSolved(res.solved);
        setStreak(res.puzzleStreak);
        setBestStreak(res.bestPuzzleStreak);
      })
      .catch(() => {
        // Offline/local fallback uses deterministic shared daily puzzle
      });
  }, []);

  function resetPuzzle() {
    if (replyTimerRef.current) {
      window.clearTimeout(replyTimerRef.current);
      replyTimerRef.current = null;
    }
    setWaitingReply(false);
    setFen(puzzle.fen);
    setStepIdx(0);
    setSubmittedMoves([]);
    setFeedback(null);
    setShowHint(false);
    setLastMove(null);
  }

  function handleMove(from: string, to: string, promo?: PromotionPiece): boolean {
    if (solved || waitingReply) return false;
    const chess = new Chess(fen);
    let mv;
    try {
      mv = chess.move({ from, to, promotion: promo });
    } catch {
      return false;
    }
    if (!mv) return false;

    const uci = `${from}${to}${promo ?? ''}`.toLowerCase();
    const expected = puzzle.solutionUci[stepIdx]?.toLowerCase();

    if (uci === expected || chess.isCheckmate()) {
      sound.move();
      haptics.move();
      setFen(chess.fen());
      setLastMove({ from, to });
      const nextSubmitted = [...submittedMoves, uci];
      setSubmittedMoves(nextSubmitted);

      // Check if puzzle is complete
      if (stepIdx + 1 >= puzzle.solutionUci.length || chess.isCheckmate()) {
        setSolved(true);
        setFeedback(null);
        sound.win();
        haptics.win();
        api.submitPuzzleSolve(puzzle.date, nextSubmitted)
          .then((res) => {
            setStreak(res.puzzleStreak);
            setBestStreak(res.bestPuzzleStreak);
            onStreakUpdate(res.puzzleStreak, res.bestPuzzleStreak);
          })
          .catch(() => {
            setStreak((s) => Math.max(1, s + 1));
          });
      } else {
        // Play opponent reply after short pause
        const replyUci = puzzle.solutionUci[stepIdx + 1];
        setStepIdx(stepIdx + 2);
        setWaitingReply(true);
        replyTimerRef.current = window.setTimeout(() => {
          const nextChess = new Chess(chess.fen());
          const parsed = uciToMove(replyUci);
          const rm = nextChess.move(parsed);
          if (rm) {
            setFen(nextChess.fen());
            setLastMove({ from: rm.from, to: rm.to });
            sound.move();
          }
          setWaitingReply(false);
        }, 420);
      }
      return true;
    }

    sound.illegal();
    haptics.lose();
    setFeedback(t(lang, 'puzzleWrong'));
    return false;
  }

  const hintArrow = showHint && puzzle.solutionUci[stepIdx]
    ? { from: puzzle.solutionUci[stepIdx].slice(0, 2), to: puzzle.solutionUci[stepIdx].slice(2, 4) }
    : null;

  return (
    <main className="screen">
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <div>
          <h1 style={{ fontFamily: 'var(--font-display)', fontSize: 20, margin: 0 }}>{t(lang, 'puzzleTitle')}</h1>
          <div style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
            {lang === 'hi' ? puzzle.titleHi : puzzle.titleEn} · ★ {puzzle.rating}
          </div>
        </div>
        <div style={{ display: 'flex', gap: 6 }}>
          <div className="rating-pill">
            <Flame size={13} />
            <span>{streak}</span>
          </div>
          <div className="rating-pill" style={{ borderColor: 'var(--border-subtle)' }}>
            <Trophy size={12} />
            <span>{bestStreak}</span>
          </div>
        </div>
      </div>

      <BoardView
        fen={fen}
        orientation={puzzle.sideToMove}
        boardTheme={boardTheme}
        pieceSet={pieceSet}
        lang={lang}
        interactive={!solved && !waitingReply}
        allowedColor={puzzle.sideToMove}
        lastMove={lastMove}
        hintMove={hintArrow}
        onMove={handleMove}
      />

      {feedback && (
        <div className="status-banner" style={{ borderColor: 'var(--danger)', color: 'var(--danger)' }}>
          {feedback}
        </div>
      )}

      {showHint && !solved && (
        <div className="status-banner">
          {lang === 'hi' ? puzzle.hintHi : puzzle.hintEn}
        </div>
      )}

      {solved && (
        <section className="section-card" style={{ borderColor: 'var(--success)', textAlign: 'center' }}>
          <h3 style={{ margin: '0 0 4px', color: 'var(--success)', fontFamily: 'var(--font-display)' }}>
            {t(lang, 'puzzleSolved')}
          </h3>
          <p style={{ margin: '0 0 12px', fontSize: 13, color: 'var(--text-secondary)' }}>
            {t(lang, 'puzzleSolvedDesc')}
          </p>
          <button
            type="button"
            className="btn btn-gold btn-full"
            onClick={() => shareTelegramText(`🔥 I solved today's Shatranj Arena puzzle! Streak: ${streak} days!`)}
          >
            <Share2 size={15} />
            {t(lang, 'shareResult')}
          </button>
        </section>
      )}

      {!solved && (
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
          <button type="button" className="btn btn-ghost" onClick={() => setShowHint(true)}>
            <Lightbulb size={15} />
            {t(lang, 'puzzleHint')}
          </button>
          <button type="button" className="btn btn-ghost" onClick={resetPuzzle}>
            <RotateCcw size={15} />
            {t(lang, 'puzzleReset')}
          </button>
        </div>
      )}
    </main>
  );
}
