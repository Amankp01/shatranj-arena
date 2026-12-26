import { useEffect, useRef } from 'react';
import type { Language, PieceColor, PieceSetId, PromotionPiece } from '@shatranj/shared';
import { t } from '../i18n/strings';
import { PieceGlyph } from './PieceSVGs';

interface PromotionModalProps {
  open: boolean;
  color: PieceColor;
  pieceSet: PieceSetId;
  lang: Language;
  onSelect: (piece: PromotionPiece) => void;
  onCancel: () => void;
}

const PROMO_ORDER: PromotionPiece[] = ['q', 'r', 'b', 'n'];

export function PromotionModal({ open, color, pieceSet, lang, onSelect, onCancel }: PromotionModalProps) {
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      dialog.showModal();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  return (
    <dialog
      ref={ref}
      className="arena-dialog"
      aria-labelledby="promo-dialog-title"
      onCancel={(e) => {
        e.preventDefault();
        onCancel();
      }}
    >
      <h1 id="promo-dialog-title">{t(lang, 'promoteTitle')}</h1>
      <div className="promo-grid">
        {PROMO_ORDER.map((p) => {
          const code = `${color}${p.toUpperCase()}` as 'wQ' | 'wR' | 'wB' | 'wN' | 'bQ' | 'bR' | 'bB' | 'bN';
          return (
            <button
              key={p}
              type="button"
              className="promo-btn"
              aria-label={p}
              onClick={() => onSelect(p)}
              autoFocus={p === 'q'}
            >
              <PieceGlyph code={code} set={pieceSet} />
            </button>
          );
        })}
      </div>
    </dialog>
  );
}
