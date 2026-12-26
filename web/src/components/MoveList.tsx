import { useEffect, useRef } from 'react';
import type { MoveAnalysis, MoveRecord } from '@shatranj/shared';

interface MoveListProps {
  moves: MoveRecord[];
  currentPly: number;
  analyses?: MoveAnalysis[];
  onSelectPly: (ply: number) => void;
}

const EVAL_SYMBOL: Record<MoveAnalysis['classification'], string> = {
  best: '★',
  good: '',
  inaccuracy: '?!',
  mistake: '?',
  blunder: '??',
};

export function MoveList({ moves, currentPly, analyses, onSelectPly }: MoveListProps) {
  const stripRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = stripRef.current;
    if (!el) return;
    if (currentPly === moves.length) {
      el.scrollLeft = el.scrollWidth;
    }
  }, [moves.length, currentPly]);

  if (moves.length === 0) {
    return (
      <div className="move-strip" style={{ justifyContent: 'center', color: 'var(--text-muted)', fontSize: 12 }}>
        1. ...
      </div>
    );
  }

  return (
    <div className="move-strip" ref={stripRef}>
      {moves.map((m, idx) => {
        const moveNum = Math.floor(idx / 2) + 1;
        const analysis = analyses?.[idx];
        const cls = analysis ? `eval-${analysis.classification}` : '';
        return (
          <div key={m.ply} style={{ display: 'inline-flex', alignItems: 'center', gap: 2 }}>
            {idx % 2 === 0 && <span className="move-pair-num">{moveNum}.</span>}
            <button
              type="button"
              className={`move-chip ${cls} ${currentPly === m.ply ? 'current' : ''}`}
              onClick={() => onSelectPly(m.ply)}
            >
              <span>{m.san}</span>
              {analysis && EVAL_SYMBOL[analysis.classification] && (
                <span style={{ fontSize: 10, opacity: 0.9 }}>{EVAL_SYMBOL[analysis.classification]}</span>
              )}
            </button>
          </div>
        );
      })}
    </div>
  );
}
