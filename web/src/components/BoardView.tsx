import { useEffect, useMemo, useState } from 'react';
import { Chess, type Square } from 'chess.js';
import { Chessboard, type PieceDropHandlerArgs, type SquareHandlerArgs } from 'react-chessboard';
import {
  BOARD_THEMES,
  getKingSquare,
  type BoardThemeId,
  type Language,
  type PieceColor,
  type PieceSetId,
  type PromotionPiece,
} from '@shatranj/shared';
import { useCustomPieces } from './PieceSVGs';
import { PromotionModal } from './PromotionModal';
import { haptics } from '../telegram/tg';

interface BoardViewProps {
  fen: string;
  orientation: PieceColor;
  boardTheme: BoardThemeId;
  pieceSet: PieceSetId;
  lang: Language;
  interactive: boolean;
  /** Optional restriction to only move this side's pieces */
  allowedColor?: PieceColor | null;
  lastMove?: { from: string; to: string } | null;
  hintMove?: { from: string; to: string } | null;
  onMove: (from: string, to: string, promotion?: PromotionPiece) => boolean;
}

export function BoardView({
  fen,
  orientation,
  boardTheme,
  pieceSet,
  lang,
  interactive,
  allowedColor,
  lastMove,
  hintMove,
  onMove,
}: BoardViewProps) {
  const [selectedSq, setSelectedSq] = useState<string | null>(null);
  const [pendingPromo, setPendingPromo] = useState<{ from: string; to: string; color: PieceColor } | null>(null);

  // Clear stale selection whenever position changes (opponent move, undo, reset, review step)
  useEffect(() => {
    setSelectedSq(null);
  }, [fen]);

  const theme = useMemo(
    () => BOARD_THEMES.find((bt) => bt.id === boardTheme) ?? BOARD_THEMES[0],
    [boardTheme],
  );
  const pieces = useCustomPieces(pieceSet);

  const chess = useMemo(() => {
    try {
      return new Chess(fen);
    } catch {
      return new Chess();
    }
  }, [fen]);

  const legalTargets = useMemo(() => {
    if (!selectedSq || !interactive) return [];
    try {
      return chess.moves({ square: selectedSq as Square, verbose: true });
    } catch {
      return [];
    }
  }, [chess, selectedSq, interactive]);

  const checkKingSquare = useMemo(() => {
    if (!chess.inCheck()) return null;
    return getKingSquare(chess, chess.turn());
  }, [chess]);

  const squareStyles = useMemo(() => {
    const styles: Record<string, React.CSSProperties> = {};

    if (lastMove) {
      styles[lastMove.from] = { backgroundColor: theme.lastMoveLight };
      styles[lastMove.to] = { backgroundColor: theme.lastMoveDark };
    }

    if (hintMove) {
      styles[hintMove.from] = {
        ...styles[hintMove.from],
        boxShadow: 'inset 0 0 0 3px #46c48a',
        backgroundColor: 'rgba(70, 196, 138, 0.34)',
      };
      styles[hintMove.to] = {
        ...styles[hintMove.to],
        boxShadow: 'inset 0 0 0 3px #46c48a',
        backgroundColor: 'rgba(70, 196, 138, 0.42)',
      };
    }

    if (selectedSq) {
      styles[selectedSq] = {
        ...styles[selectedSq],
        backgroundColor: 'rgba(231, 192, 93, 0.52)',
      };
    }

    for (const mv of legalTargets) {
      const isCapture = Boolean(mv.captured);
      styles[mv.to] = {
        ...styles[mv.to],
        backgroundImage: isCapture
          ? 'radial-gradient(circle, transparent 58%, rgba(20, 20, 20, 0.42) 60%, rgba(20, 20, 20, 0.42) 72%, transparent 74%)'
          : 'radial-gradient(circle, rgba(20, 20, 20, 0.34) 22%, transparent 24%)',
      };
    }

    if (checkKingSquare) {
      styles[checkKingSquare] = {
        ...styles[checkKingSquare],
        backgroundImage: 'radial-gradient(circle, rgba(235, 58, 65, 0.92) 0%, rgba(190, 20, 30, 0.72) 55%, transparent 80%)',
      };
    }

    return styles;
  }, [lastMove, hintMove, selectedSq, legalTargets, checkKingSquare, theme]);

  const arrows = useMemo(() => {
    if (!hintMove) return [];
    return [
      {
        startSquare: hintMove.from,
        endSquare: hintMove.to,
        color: 'rgba(70, 196, 138, 0.85)',
      },
    ];
  }, [hintMove]);

  function needsPromotion(from: string, to: string): PieceColor | null {
    const piece = chess.get(from as Square);
    if (!piece || piece.type !== 'p') return null;
    if ((piece.color === 'w' && to[1] === '8') || (piece.color === 'b' && to[1] === '1')) {
      const candidates = chess.moves({ square: from as Square, verbose: true });
      if (candidates.some((m) => m.to === to && Boolean(m.promotion))) {
        return piece.color;
      }
    }
    return null;
  }

  function tryMove(from: string, to: string): boolean {
    if (!interactive) return false;
    if (allowedColor && chess.turn() !== allowedColor) return false;
    const promoColor = needsPromotion(from, to);
    if (promoColor) {
      setPendingPromo({ from, to, color: promoColor });
      setSelectedSq(null);
      return false;
    }
    const ok = onMove(from, to);
    if (ok) setSelectedSq(null);
    return ok;
  }

  function handlePieceDrop({ sourceSquare, targetSquare }: PieceDropHandlerArgs): boolean {
    if (!targetSquare || sourceSquare === targetSquare) return false;
    return tryMove(sourceSquare, targetSquare);
  }

  function handleSquareClick({ square }: SquareHandlerArgs) {
    if (!interactive) return;
    if (allowedColor && chess.turn() !== allowedColor) return;

    // If a piece is already selected, attempt move if target is legal
    if (selectedSq) {
      if (selectedSq === square) {
        setSelectedSq(null);
        return;
      }
      const isLegal = legalTargets.some((m) => m.to === square);
      if (isLegal) {
        tryMove(selectedSq, square);
        return;
      }
    }

    // Otherwise select piece if it belongs to current side to move
    const p = chess.get(square as Square);
    if (p && p.color === chess.turn() && (!allowedColor || p.color === allowedColor)) {
      setSelectedSq(square);
      haptics.select();
    } else {
      setSelectedSq(null);
    }
  }

  return (
    <div className="board-frame" style={{ boxShadow: `0 18px 46px rgba(0,0,0,0.52), 0 0 0 2px ${theme.borderColor}` }}>
      <Chessboard
        options={{
          id: 'shatranj-arena-board',
          position: fen,
          boardOrientation: orientation === 'w' ? 'white' : 'black',
          allowDragging: interactive,
          animationDurationInMs: 180,
          showNotation: true,
          squareStyles,
          arrows,
          pieces,
          lightSquareStyle: { backgroundColor: theme.lightSquare },
          darkSquareStyle: { backgroundColor: theme.darkSquare },
          boardStyle: { borderRadius: '8px' },
          onPieceDrop: handlePieceDrop,
          onSquareClick: handleSquareClick,
          canDragPiece: ({ square }) => {
            if (!interactive || !square) return false;
            const p = chess.get(square as Square);
            if (!p) return false;
            if (allowedColor && p.color !== allowedColor) return false;
            return p.color === chess.turn();
          },
        }}
      />
      <PromotionModal
        open={Boolean(pendingPromo)}
        color={pendingPromo?.color ?? 'w'}
        pieceSet={pieceSet}
        lang={lang}
        onSelect={(promo) => {
          if (pendingPromo) {
            onMove(pendingPromo.from, pendingPromo.to, promo);
          }
          setPendingPromo(null);
        }}
        onCancel={() => setPendingPromo(null)}
      />
    </div>
  );
}
