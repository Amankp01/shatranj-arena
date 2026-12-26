import { useEffect, useRef } from 'react';
import { Crown, RotateCcw, Search, Share2, Home } from 'lucide-react';
import type { GameResultReason, Language, PieceColor } from '@shatranj/shared';
import { t, type StringKey } from '../i18n/strings';

interface GameOverModalProps {
  open: boolean;
  winner: PieceColor | 'draw' | null;
  playerColor: PieceColor;
  reason: GameResultReason | null;
  ratingDelta?: number | null;
  canRematch: boolean;
  rematchPending: boolean;
  lang: Language;
  onRematch: () => void;
  onReview: () => void;
  onShare: () => void;
  onHome: () => void;
  onClose: () => void;
}

const REASON_KEY: Record<GameResultReason, StringKey> = {
  checkmate: 'reasonCheckmate',
  resign: 'reasonResign',
  timeout: 'reasonTimeout',
  stalemate: 'reasonStalemate',
  repetition: 'reasonRepetition',
  fifty_move: 'reasonFifty',
  insufficient_material: 'reasonInsufficient',
  draw_agreement: 'reasonAgreement',
  aborted: 'reasonResign',
};

export function GameOverModal({
  open,
  winner,
  playerColor,
  reason,
  ratingDelta,
  canRematch,
  rematchPending,
  lang,
  onRematch,
  onReview,
  onShare,
  onHome,
  onClose,
}: GameOverModalProps) {
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    else if (!open && dialog.open) dialog.close();
  }, [open]);

  const isWin = winner !== 'draw' && winner === playerColor;
  const isDraw = winner === 'draw';
  const title = isDraw ? t(lang, 'gameDraw') : isWin ? t(lang, 'victory') : t(lang, 'defeat');
  const titleColor = isDraw ? 'var(--text-primary)' : isWin ? 'var(--gold-300)' : 'var(--danger)';

  return (
    <dialog
      ref={ref}
      className="arena-dialog"
      aria-labelledby="gameover-title"
      {...({ closedby: 'any' } as Record<string, string>)}
      onClose={() => onClose()}
      onClick={(e) => {
        if (e.target === ref.current) {
          const r = ref.current.getBoundingClientRect();
          const inside = e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom;
          if (!inside) onClose();
        }
      }}
    >
      <div style={{ textAlign: 'center', marginBottom: 14 }}>
        <div
          style={{
            width: 56,
            height: 56,
            borderRadius: 16,
            margin: '0 auto 10px',
            display: 'grid',
            placeItems: 'center',
            background: isWin ? 'rgba(231, 192, 93, 0.2)' : isDraw ? 'rgba(168, 170, 184, 0.14)' : 'rgba(233, 95, 102, 0.16)',
            color: titleColor,
            border: `1px solid ${titleColor}`,
          }}
        >
          <Crown size={28} />
        </div>
        <h1 id="gameover-title" style={{ color: titleColor, fontSize: 24 }}>{title}</h1>
        {reason && (
          <p style={{ margin: '2px 0 0', fontSize: 13, color: 'var(--text-secondary)' }}>
            {t(lang, REASON_KEY[reason])}
          </p>
        )}
        {typeof ratingDelta === 'number' && (
          <div
            style={{
              display: 'inline-block',
              marginTop: 10,
              padding: '4px 12px',
              borderRadius: 999,
              fontWeight: 700,
              fontSize: 14,
              background: ratingDelta >= 0 ? 'rgba(70, 196, 138, 0.15)' : 'rgba(233, 95, 102, 0.15)',
              color: ratingDelta >= 0 ? 'var(--success)' : 'var(--danger)',
            }}
          >
            Elo {ratingDelta >= 0 ? `+${ratingDelta}` : ratingDelta}
          </div>
        )}
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        <button type="button" className="btn btn-gold btn-full" onClick={onReview} autoFocus>
          <Search size={16} />
          {t(lang, 'review')}
        </button>
        {canRematch && (
          <button type="button" className="btn btn-ghost btn-full" onClick={onRematch} disabled={rematchPending}>
            <RotateCcw size={16} />
            {rematchPending ? t(lang, 'rematchSent') : t(lang, 'rematch')}
          </button>
        )}
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
          <button type="button" className="btn btn-ghost" onClick={onShare}>
            <Share2 size={15} />
            {t(lang, 'shareResult')}
          </button>
          <button type="button" className="btn btn-ghost" onClick={onHome}>
            <Home size={15} />
            {t(lang, 'backHome')}
          </button>
        </div>
      </div>
    </dialog>
  );
}
